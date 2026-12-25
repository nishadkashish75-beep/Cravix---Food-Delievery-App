import { getApps, initializeApp } from "firebase/app";
import {
  browserLocalPersistence,
  browserSessionPersistence,
  getAuth,
  GoogleAuthProvider,
  inMemoryPersistence,
  sendPasswordResetEmail,
  setPersistence,
  updatePassword
} from "firebase/auth";
import {
  mongoDb,
  registerDbAuth,
  testMongoDbHealth
} from "./utils/mongoDbClient";
import firebaseConfig from "../../firebase-applet-config.json";
const app = initializeApp(firebaseConfig);
const db = mongoDb;
const auth = getAuth(app);
registerDbAuth(auth);
const googleProvider = new GoogleAuthProvider();
const BOOTSTRAPPED_ADMIN_EMAIL = "capstone0735@gmail.com";
const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
const PROVISIONER_APP_NAME = "CravixProvisioner";

async function getProvisionerAuth() {
  const existing = getApps().find((a) => a.name === PROVISIONER_APP_NAME);
  const provApp = existing || initializeApp(firebaseConfig, PROVISIONER_APP_NAME);
  const provAuth = getAuth(provApp);
  await setPersistence(provAuth, inMemoryPersistence);
  return provAuth;
}
var OperationType = /* @__PURE__ */ ((OperationType2) => {
  OperationType2["CREATE"] = "create";
  OperationType2["UPDATE"] = "update";
  OperationType2["DELETE"] = "delete";
  OperationType2["LIST"] = "list";
  OperationType2["GET"] = "get";
  OperationType2["WRITE"] = "write";
  return OperationType2;
})(OperationType || {});
function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map((provider) => ({
        providerId: provider.providerId,
        email: provider.email
      })) || []
    },
    operationType,
    path
  };
  console.error("Database Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
function isAbortError(error) {
  if (!error) return false;
  if (typeof error === "object") {
    const name = "name" in error ? String(error.name || "") : "";
    const code = "code" in error ? String(error.code || "") : "";
    if (name === "AbortError" || code === "aborted") return true;
  }
  if (error instanceof Error && /\bAbortError\b/i.test(error.message)) {
    return true;
  }
  return false;
}
async function testConnection() {
  return testMongoDbHealth();
}
export {
  BOOTSTRAPPED_ADMIN_EMAIL,
  FIREBASE_PROJECT_ID,
  OperationType,
  auth,
  browserLocalPersistence,
  browserSessionPersistence,
  db,
  getProvisionerAuth,
  googleProvider,
  handleFirestoreError,
  isAbortError,
  sendPasswordResetEmail,
  setPersistence,
  testConnection,
  updatePassword
};
