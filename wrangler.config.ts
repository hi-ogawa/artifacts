import { defineWranglerConfig } from "wrangler/experimental-config";

export default defineWranglerConfig({
	// Only for public/_redirects, which keeps the old artifact URLs working
	assetsDirectory: "./public",
});
