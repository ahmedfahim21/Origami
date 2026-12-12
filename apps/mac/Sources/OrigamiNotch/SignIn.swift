import AppKit
import AuthenticationServices

/// Signs in through the browser. Google refuses sign-in inside an app's web view, so this opens
/// Origami's /connect/mac page in a system sign-in sheet; once signed in, the page sends the session
/// to origami://session, which only this sheet receives.
final class SignIn: NSObject, ASWebAuthenticationPresentationContextProviding {
    enum Failure: Error, CustomStringConvertible {
        case cancelled
        case badAnswer(String)
        case other(Error)

        var description: String {
            switch self {
            case .cancelled: return "Sign-in was cancelled."
            case .badAnswer(let why): return why
            case .other(let error): return error.localizedDescription
            }
        }
    }

    private var session: ASWebAuthenticationSession?
    private weak var anchor: NSWindow?

    func start(anchor: NSWindow, done: @escaping (Result<(access: String, refresh: String), Failure>) -> Void) {
        self.anchor = anchor
        let state = Self.randomState()
        var url = URLComponents(url: Config.origin.appendingPathComponent("connect/mac"), resolvingAgainstBaseURL: false)!
        url.queryItems = [URLQueryItem(name: "state", value: state)]
        let session = ASWebAuthenticationSession(url: url.url!, callback: .customScheme("origami")) { callback, error in
            DispatchQueue.main.async {
                if let error {
                    if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin { return done(.failure(.cancelled)) }
                    return done(.failure(.other(error)))
                }
                guard let callback else { return done(.failure(.badAnswer("The sign-in page didn't answer."))) }
                done(Self.tokens(from: callback, state: state))
            }
        }
        session.presentationContextProvider = self
        session.prefersEphemeralWebBrowserSession = false
        self.session = session
        if !session.start() { done(.failure(.badAnswer("macOS couldn't open the sign-in sheet."))) }
    }

    /// The session from origami://session#state=…&access_token=…&refresh_token=…, if its state is ours.
    static func tokens(from url: URL, state: String) -> Result<(access: String, refresh: String), Failure> {
        guard url.scheme == "origami", url.host == "session", let fragment = url.fragment else { return .failure(.badAnswer("The sign-in page answered with the wrong address.")) }
        var parts = URLComponents()
        parts.percentEncodedQuery = fragment
        let items = Dictionary(uniqueKeysWithValues: (parts.queryItems ?? []).compactMap { item in item.value.map { (item.name, $0) } })
        guard items["state"] == state else { return .failure(.badAnswer("The sign-in answer wasn't for this request.")) }
        guard let access = items["access_token"], let refresh = items["refresh_token"], !access.isEmpty, !refresh.isEmpty else { return .failure(.badAnswer("The sign-in answer had no session.")) }
        return .success((access, refresh))
    }

    static func randomState() -> String {
        var bytes = [UInt8](repeating: 0, count: 24)
        guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else { fatalError("No secure random bytes available") }
        return Data(bytes).base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        anchor ?? NSApplication.shared.windows.first ?? ASPresentationAnchor()
    }
}
