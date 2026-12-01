# Install The Grand Line Archive on iPhone

The Grand Line Archive can be installed on an iPhone as a Home Screen web app (PWA). This is free and does not require an Apple Developer membership or App Store publication.

## Install

1. Open the deployed **HTTPS** Grand Line Archive website in **Safari** on the iPhone.
2. Tap the **Share** button.
3. Scroll down and choose **Add to Home Screen**. If it is missing, scroll to the bottom of the Share actions, choose **Edit Actions**, and add it.
4. Turn on **Open as Web App**.
5. Tap **Add**. The Grand Line Archive icon appears on the Home Screen.
6. Open the new icon to use the standalone app window.

## What the PWA includes

- A dedicated Grand Line Archive Home Screen icon.
- Standalone display with the dark archive theme and iPhone safe-area viewport support.
- The existing website, account, catalogue, archive, inventory and scanner; this is the same application, not a second database or separate account.
- The existing camera/photo flows, subject to iOS camera permissions and a secure HTTPS origin.
- Automatic app updates: HTML navigations and application data stay network-first; the service worker only keeps versioned local JS/CSS/font assets as a fallback.

## Important limitations

- This is an installable web app, not a native App Store application.
- It still requires an internet connection for sign-in, Supabase catalogue/inventory data, card images, order features and online OCR resources.
- The service worker deliberately does **not** cache HTML pages, Supabase/API requests, authentication, storage responses, card images or user data. This avoids showing stale inventory or private account data after deployment.
- The installed app uses the same website and Supabase environment as the URL used during installation. Install from the live site only when it is ready for your normal use; do not install a preview URL as the everyday app.

## Updating

After a website deployment, close and reopen the Home Screen app while connected to the internet. The page loads the latest app shell and requests the current versioned build assets. You do not need to delete and reinstall the Home Screen app for normal website updates.

If the icon was added before the PWA metadata was deployed, remove that Home Screen icon and add it again from Safari after the updated site is live so iOS can pick up the new app name and icon.
