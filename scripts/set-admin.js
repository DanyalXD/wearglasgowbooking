const {initializeApp, applicationDefault} = require("firebase-admin/app");
const {getAuth} = require("firebase-admin/auth");

const email = process.argv[2];
if (!email) {
  console.error("Usage: node scripts/set-admin.js admin@example.com");
  process.exit(1);
}

initializeApp({credential: applicationDefault()});

getAuth().getUserByEmail(email)
  .then((user) => getAuth().setCustomUserClaims(user.uid, {
    ...(user.customClaims || {}),
    admin: true,
  }))
  .then(() => {
    console.log(`Admin access granted to ${email}. Sign out and back in to refresh the claim.`);
    process.exit(0);
  })
  .catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
