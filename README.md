# Wear Glasgow Studio Booking

A responsive multi-room studio calendar backed by Firebase Authentication and Cloud Firestore. It includes week/day views, room filtering, email and Google sign-in, booking conflict checks, editing/deletion, capacity validation, and mobile navigation.

## Connect Firebase

1. Create a project at [Firebase Console](https://console.firebase.google.com/).
2. Add a **Web app**, then copy its configuration.
3. Replace the placeholders in `firebase-config.js` with that configuration. (`firebase-config.example.js` is the committed template.)
4. In **Authentication → Sign-in method**, enable **Email/Password** and **Google**.
5. In **Firestore Database**, create a database. Start in production mode—the included rules provide access.
6. Install the Firebase CLI, sign in, and associate the folder with your project:

   ```bash
   npm install -g firebase-tools
   firebase login
   firebase use --add
   firebase deploy --only firestore:rules,firestore:indexes
   ```

Serve the folder through XAMPP at `http://localhost/Park%20Lane%20Booking/`, or deploy it with `firebase deploy --only hosting`.

> Add `localhost` and your production domain under **Authentication → Settings → Authorized domains** if they are not already present.

## Room data

The app ships with three fallback rooms, so it is usable immediately. To customize them, create documents in a `rooms` collection. Use a short document ID such as `daylight` and these fields:

```json
{
  "name": "Daylight Studio",
  "description": "Warm natural light and a seamless backdrop.",
  "capacity": 10,
  "size": "850 sq ft",
  "color": "#d57942",
  "softColor": "#faeadf",
  "active": true
}
```

Room writes require an `admin: true` custom claim. The app does not expose admin controls, preventing ordinary users from changing room definitions.

## Firestore model

- `rooms/{roomId}` — public room details.
- `bookings/{bookingId}` — title, room, local date, timestamps, guest count, notes, owner, and audit timestamps.

Authenticated users can view calendar availability. A user can create, edit, and delete only their own bookings; admins can delete any booking. The UI checks room/time overlaps immediately before each write. For high-volume or adversarial public use, move booking creation into a callable Cloud Function with a transaction to make conflict prevention fully atomic.

## Local preview without Firebase

The interface and fallback rooms render before Firebase is configured. Sign-in and booking writes remain disabled until valid credentials are added.

## Admin-only accounts

The public app supports email/password sign-in only. New accounts are created from the admin-only **Accounts** page through the `createStudioUser` callable function.

1. In Firebase Authentication, enable **Email/Password** and disable **Google**.
2. Create the first administrator manually in Firebase Console > Authentication > Users.
3. Install function dependencies and deploy:

   ```powershell
   npm --prefix functions install
   firebase.cmd deploy --only functions
   ```

4. Download a service-account JSON from Firebase Console > Project settings > Service accounts. Set `GOOGLE_APPLICATION_CREDENTIALS` to its full path, then grant the first account its admin claim:

   ```powershell
   $env:GOOGLE_APPLICATION_CREDENTIALS="C:\secure\service-account.json"
   node functions\scripts\set-admin.js admin@example.com
   ```

5. Sign out and back in. The **Accounts** navigation item will then appear.

Keep the service-account JSON outside this project and never publish it. Firebase Authentication's client signup endpoint remains available when Email/Password is enabled; fully blocking direct API signup requires an Authentication `beforeCreate` blocking function and Firebase Authentication with Identity Platform.
## Room administrators without Functions

Room creation writes directly to Firestore and does not require Cloud Functions. To designate an administrator:

1. Copy the user's UID from Firebase Console > Authentication > Users.
2. In Firestore, create a collection named `admins`.
3. Create a document whose **document ID is exactly that UID**. It can contain a field such as `email` for your own reference.
4. Publish the updated `firestore.rules` file, then have the user sign out and back in.

That user will see **Add room** on the Rooms page. Firestore rules prevent users who are not listed in `admins` from writing room documents.
## GitHub Pages

`firebase-config.js` must be committed and published because the browser imports it at runtime. Firebase web configuration values are public identifiers; security is enforced by Authentication and Firestore rules. Do not place service-account credentials or private server keys in this file.