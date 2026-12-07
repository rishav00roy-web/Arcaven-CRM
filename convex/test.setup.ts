/// <reference types="vite/client" />
// Loads all Convex function files for convex-test. (Files with more than one
// dot in the name, like this one and *.test.ts, are not deployed by Convex.)
export const modules = import.meta.glob("./**/!(*.*.*)*.*s");
