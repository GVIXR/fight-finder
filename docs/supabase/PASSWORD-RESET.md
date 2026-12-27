# Password reset setup

The app accepts a reset **link** (web) or a **code** (web and Android). Both need settings in the
Supabase dashboard, which are not part of the migrations:

1. **Authentication → URL Configuration:** set the Site URL to the hosted web app and add
   `https://<your-domain>/reset-password` to the redirect URLs (plus
   `http://localhost:5173/reset-password` for development).
2. **Authentication → Email Templates → Reset Password:** include the code. Android users cannot
   finish a reset without it.

   ```html
   <h2>Reset your Fight Finder password</h2>
   <p>Your code: <strong>{{ .Token }}</strong></p>
   <p>On the web you can also <a href="{{ .ConfirmationURL }}">open this link</a>.</p>
   ```

   The code and the link are the same single-use token: using one invalidates the other.
   Leave the link out until the web app is hosted.
