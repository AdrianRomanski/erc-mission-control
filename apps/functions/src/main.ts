// Must stay the first import: it sets region and maxInstances for every function below.
import './global-options';

export { health } from './health';
export { inviteJudge, listJudges, resetJudgeAccess, updateJudge } from './judges';
