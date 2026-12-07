import { httpRouter } from "convex/server";
import { auth } from "./auth";

const http = httpRouter();

// Login endpoints used by Convex Auth.
auth.addHttpRoutes(http);

// The invoice file route (short-lived links) is added in step 4.

export default http;
