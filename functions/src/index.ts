import { initializeApp } from "firebase-admin/app";
import { setGlobalOptions } from "firebase-functions/v2";
import { REGION } from "./config.js";

initializeApp();
setGlobalOptions({ region: REGION, maxInstances: 10 });

export { moderateContent } from "./callable.js";
export {
  moderatePost,
  moderateFacultyPost,
  moderateComment,
  moderateListing,
  moderateProfile,
} from "./triggers.js";
export { resolveBlockedContent, onAppealWritten } from "./appeals.js";
export { onDirectMessageCreated } from "./notifications.js";
export { setFullName, applyNameChangeRequest } from "./profileName.js";
export {
  notifyPostComment,
  notifyFacultyPostComment,
  notifyPostPollVote,
  notifyFacultyPollVote,
} from "./socialNotifications.js";
export {
  syncPostCommentCount,
  syncFacultyPostCommentCount,
  cleanupDeletedPost,
  cleanupDeletedFacultyPost,
} from "./postCleanup.js";
