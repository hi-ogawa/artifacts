import { bindings, defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "artifacts",
		compatibilityDate: "2026-06-17",
		entrypoint: "./src/index.js",
		env: {
			// GitHub users whose public gists and repos are served under /_gist and /_github
			ALLOWED_USERS: bindings.text("hi-ogawa,hi-ogawa-agent"),
		},
	},
});
