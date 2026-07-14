const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {initializeApp} = require("firebase-admin/app");
const {getAuth} = require("firebase-admin/auth");
const {getFirestore, FieldValue} = require("firebase-admin/firestore");

initializeApp();

exports.createStudioUser = onCall({region: "europe-west2"}, async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "You must sign in first.");
  }
  if (request.auth.token.admin !== true) {
    throw new HttpsError("permission-denied", "Only administrators can create accounts.");
  }

  const email = String(request.data?.email || "").trim().toLowerCase();
  const password = String(request.data?.password || "");
  const displayName = String(request.data?.displayName || "").trim();

  if (!displayName || displayName.length > 80) {
    throw new HttpsError("invalid-argument", "Enter a valid display name.");
  }
  if (!/^\S+@\S+\.\S+$/.test(email)) {
    throw new HttpsError("invalid-argument", "Enter a valid email address.");
  }
  if (password.length < 8 || password.length > 128) {
    throw new HttpsError("invalid-argument", "The temporary password must be 8–128 characters.");
  }

  try {
    const user = await getAuth().createUser({email, password, displayName});
    await getFirestore().collection("users").doc(user.uid).set({
      email,
      displayName,
      role: "member",
      createdBy: request.auth.uid,
      createdAt: FieldValue.serverTimestamp(),
    });
    return {uid: user.uid, email: user.email, displayName: user.displayName};
  } catch (error) {
    if (error.code === "auth/email-already-exists") {
      throw new HttpsError("already-exists", "An account already uses that email address.");
    }
    console.error("Account creation failed", error);
    throw new HttpsError("internal", "The account could not be created.");
  }
});
