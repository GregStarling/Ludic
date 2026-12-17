/** Reads a project's files in its own thread, so a server can keep answering while a large project is read. */

import { parentPort, workerData } from "node:worker_threads";
import { describeBuild } from "./build-info.mjs";

parentPort.postMessage(describeBuild(workerData.projectDir, workerData.played));
