import SwiftUI
import PhotosUI

struct HostConversationView: View {
    let roomId: String
    let hostId: String
    /// Index into RoomTexture.all drawn until the room's own state arrives: the start screen's, which is the room's
    let textureIndex: Int

    @Environment(\.dismiss) var dismiss
    @Environment(\.scenePhase) private var scenePhase
    @StateObject var viewModel: HostRoomViewModel
    @State var messageText = ""
    @FocusState var isTextEditorFocused: Bool
    @State var replyToId: String?
    @State var showCloseConfirmation = false
    @State var showDrawingComposer = false
    @State var showCamera = false
    @State var showPhotoLibrary = false
    @State var selectedPhotoItem: PhotosPickerItem?
    @State var showQRCode = false
    @State var hostLanguage: String = UserDefaults.standard.string(forKey: "enchatto_lastLanguage") ?? "en"
    @State var contextMenuMessageId: String?
    /// Not @State: row frames change every scroll frame and must not re-render the room
    @State var messageFrames = MessageFrameStore()
    @State var messageToDelete: String?
    /// The guest the host asked to make the host, while the dialog asks first
    @State var hostCandidate: Participant?
    @AppStorage("enchatto_showEnglish") var showEnglish = true
    @AppStorage("enchatto_showJapanese") var showJapanese = true
    @AppStorage("enchatto_showRomaji") var showRomaji = true
    /// ElevenLabs voice for "say it aloud" (same IDs as the web picker)
    @AppStorage("enchatto_ttsVoice_en") var ttsVoiceEn = TtsVoices.defaultId(for: "en")
    @AppStorage("enchatto_ttsVoice_ja") var ttsVoiceJa = TtsVoices.defaultId(for: "ja")
    @AppStorage(ChatTextSize.storageKey) var chatTextSize: ChatTextSize = .small
    /// The things to say over the message box (SuggestionStrip), and whether each has the other language under her
    /// own. Unset, `suggestUnder` goes by her language
    @AppStorage("enchatto_showSuggestions") var showSuggestions = true
    @AppStorage("enchatto_suggestUnder") var suggestUnderSaved: Bool?
    /// The words the strip's last chip put in the field: the strip stays while the field holds them
    @State var stripFilled = ""
    @State var showHostSettings = false
    @State var showInRoom = false
    @State var fullScreenImage: (url: String, messageId: String)?
    @State var showGamePicker = false
    /// The web view Chatto Dash is played in: this room's, loaded ahead and kept between showings
    @StateObject var dashWeb = DashWebStore()
    @State var showGameReplay = false
    @State var showGameTask = false
    @State var showQuitGameConfirm = false
    /// The live step when the host quit. Letting go of a held guess uncovers it, and that must not bring
    /// the game cover back
    @State var quitOnStepId: String?
    @State var showEndGameConfirm = false
    @State var hiddenOfflineIds: Set<String> = []  // participants hidden after 10s offline
    @State var showWordRushGame = false
    @State var showEmojiMatchGame = false
    @State var showTruthOrDareGame = false
    @State var minimizedTruthOrDareGameId: String? = nil
    @State var minimizedEmojiMatchGameId: String? = nil
    @State var minimizedEmojiBingoGameId: String? = nil
    @State var minimizedWordRushGameId: String? = nil
    @State var showEmojiBingoGame = false
    @State var showDashGame = false
    @State var minimizedDashGameId: String? = nil
    @StateObject var speechRecognizer = SpeechRecognizer()
    /// "text" or "voice": what the send button does while dictating; remembered between dictations
    @AppStorage("enchatto_voiceMode") var voiceMode = "text"
    @AppStorage("enchatto_voiceModeHinted") var voiceModeHinted = false
    @State var modeNudge = false
    @State var micLongPressed = false
    @State var toolsOpen = false
    @State var preVoiceText = ""
    @State var transcribingDictation = false
    @State var vibe = VibeReading()
    @State var vibeConfetti = 0
    @State var logoHop = 0
    @State var screenOpenedAt = Date()
    /// Messages looked over for party mode (partyForNewMessages); nil until the first load is over
    @State var partySeenIds: Set<String>?
    @State var vibeFloaters: [VibeFloater] = []
    @State var joinCutIn: JoinCutIn?
    @Environment(\.accessibilityReduceMotion) var reduceMotion

    init(roomId: String, hostId: String, enteredAsHost: Bool = true, textureIndex: Int = 0) {
        self.roomId = roomId
        self.hostId = hostId
        self.textureIndex = textureIndex
        _viewModel = StateObject(wrappedValue: HostRoomViewModel(roomId: roomId, hostId: hostId, enteredAsHost: enteredAsHost))
    }

    /// Index into RoomTexture.all this screen is drawn on: the room's own once its state is here
    var shownTextureIndex: Int { viewModel.textureIndex ?? textureIndex }

    var body: some View {
        VStack(spacing: 0) {
            headerView

            gameStatusBarSection

            if viewModel.isOffline || viewModel.pollIssue != nil || viewModel.isSendDelayed {
                offlineBanner
            }

            if viewModel.isLoading {
                Spacer()
                VStack(spacing: 10) {
                    ChattoView(size: 64)
                    Text(L.t("Loading...", hostLanguage))
                        .font(.round(14, .black))
                        .foregroundStyle(EC.inkSoft)
                }
                Spacer()
            } else if viewModel.messages.isEmpty {
                emptyStateView
            } else {
                messageListView
            }

            // Resolved through the view model: the bar stays when the placeholder being replied to becomes the server's copy
            if let replyId = replyToId,
               let replyMsg = viewModel.message(withId: replyId) {
                replyIndicator(for: replyMsg)
            }

            if !viewModel.isClosed {
                inputView
            } else {
                closedBanner
            }
        }
        .background { FadingRoomBackground(index: shownTextureIndex).ignoresSafeArea() }
        .navigationBarBackButtonHidden(true)
        .toolbar(.hidden, for: .navigationBar)
        .background { offlineTranslatorBridge }
        .onAppear { viewModel.startObserving() }
        .onDisappear { viewModel.stopObserving() }
        .onChange(of: scenePhase) { newPhase in
            viewModel.handleScenePhase(newPhase)
        }
        .onChange(of: viewModel.participants) { participants in
            updateHiddenOfflineIds(participants: participants)
        }
        .onChange(of: replyToId) { viewModel.considerReplyIdeas(replyingTo: $0) }
        .onChange(of: messagesArrival) { _ in partyForNewMessages() }
        .alert("Error", isPresented: .init(
            get: { viewModel.error != nil },
            set: { if !$0 { viewModel.error = nil } }
        )) {
            Button("OK") { viewModel.error = nil }
        } message: {
            Text(viewModel.error ?? "")
        }
        .sheet(isPresented: $viewModel.showParticipantSheet) {
            settingsSheet
        }
        .sheet(isPresented: $showInRoom) {
            inRoomSheet
        }
        .overlay { hostSettingsOverlay }
        .overlay { contextMenuOverlay }
        .overlay { qrOverlay }
        .overlay {
            ZStack {
                vibeConfettiLayer
                joinCutInLayer
                fullScreenImageOverlay
            }
        }
        .overlay(alignment: .topTrailing) { minimizedGameResumeButtons }
        .overlay { DebugConsoleView() }
        .onTapGesture(count: 3) {
            DebugConsole.shared.isEnabled.toggle()
        }
        .confirmationDialog(
            L.t("Delete this message?", hostLanguage),
            isPresented: Binding(
                get: { messageToDelete != nil },
                set: { if !$0 { messageToDelete = nil } }
            ),
            titleVisibility: .visible
        ) {
            Button(L.t("Delete", hostLanguage), role: .destructive) {
                if let id = messageToDelete {
                    Task { await viewModel.deleteMessage(messageId: id) }
                }
            }
        } message: {
            Text(L.t("This will remove the message for everyone.", hostLanguage))
        }
        // A view shown over the room draws ecPaperBackground() on the room's texture. What a sheet or a cover
        // shows is given the index again where it is presented, so that it does not rest on what a
        // presentation inherits from its presenter
        .environment(\.roomTextureIndex, shownTextureIndex)
    }

    // MARK: - Offline translation bridge

    @ViewBuilder
    private var offlineTranslatorBridge: some View {
        if #available(iOS 18.0, *) {
            OfflineTranslator(viewModel: viewModel)
        }
    }

}

#Preview {
    NavigationStack {
        HostConversationView(roomId: "mock-room", hostId: "mock-host")
    }
}
