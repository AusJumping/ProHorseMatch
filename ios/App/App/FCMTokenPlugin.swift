import Foundation
import Capacitor
import FirebaseMessaging

// Bridges Firebase's FCM token (captured in AppDelegate's MessagingDelegate)
// through to JavaScript, mirroring the token Android already gets directly
// from Capacitor's standard PushNotifications 'registration' event.
@objc(FCMTokenPlugin)
public class FCMTokenPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FCMTokenPlugin"
    public let jsName = "FCMTokenPlugin"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getToken", returnType: CAPPluginReturnPromise)
    ]

    public override func load() {
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(onTokenRefresh(_:)),
            name: Notification.Name("FCMTokenRefresh"),
            object: nil
        )
    }

    @objc func onTokenRefresh(_ notification: Notification) {
        if let token = notification.object as? String {
            // Kept until the web page is listening, so a token that arrives early is not lost.
            notifyListeners("fcmToken", data: ["value": token], retainUntilConsumed: true)
        }
    }

    // Lets the web page ask for the token directly instead of relying on the event above.
    @objc func getToken(_ call: CAPPluginCall) {
        Messaging.messaging().token { token, error in
            if let token = token {
                call.resolve(["value": token])
            } else {
                call.reject(error?.localizedDescription ?? "No push token yet")
            }
        }
    }
}

// Capacitor only loads the plugins listed in capacitor.config.json (the ones installed from npm).
// A plugin that lives in this app, like FCMTokenPlugin, has to be registered here or it never loads.
@objc(MainViewController)
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(FCMTokenPlugin())
    }
}
