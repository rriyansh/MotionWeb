# Changelog

## 1.0.0

First stable release of the local MotionWeb workbench.

- Rebuild a missing or invalid project index from intact local project files, keeping saved scenes, timing, layout, and undo history available. Recovery selects the most recently updated intact project when the old selection cannot be recovered.
- Write project and index JSON through temporary files, then replace the saved file, instead of modifying it in place.
- Create and edit motion graphics locally with the HTML/CSS workbench, offline kinetic scripts, and optional Studio Glass scenes.
- Use built-in styling for business and creative scenes, plus local layout diagnostics and reviewed prompt enhancement.
- Render MP4, WebM, GIF, PNG frame sequences, or standalone HTML. Chromium is required for export validation; video and GIF also require FFmpeg.
