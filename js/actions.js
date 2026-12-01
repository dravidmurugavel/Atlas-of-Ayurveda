/**
 * App-level actions that coordinate several modules. They live here, with their dependencies passed
 * in, so their behaviour (which things are touched, and in what order) can be tested without a
 * browser or a map.
 */
export function createActions({ atlas, tour, features, getFilteredRecords, clearSearch, clearFilters, resetTimeline, deselect, refresh }) {
  /**
   * Frames the map on every source that currently passes the filters, so choosing a period (or any
   * filter) never leaves matches hidden off-screen in a region the person had zoomed into. With no
   * filter in effect (every source passes) it returns to the default view instead.
   */
  function showAllMatches() {
    const ids = new Set(getFilteredRecords().map((r) => r.id));
    const matching = features.filter((f) => ids.has(f.properties.id));
    if (!matching.length) return;                          // nothing matches: leave the camera alone
    if (matching.length === features.length) atlas.resetView();
    else atlas.fitToFeatures(matching);
  }

  /**
   * Returns the whole app to the state it opened in: tour ended, search and filters cleared, the
   * full period selected, nothing selected, and the camera back on the default view (centre, zoom,
   * flat and north-up). It used to move only the camera, so a narrowed period or a search term kept
   * the map showing a subset while the button suggested everything had been reset. The theme is a
   * visitor preference rather than part of the map's state, so it is left as chosen.
   *
   * State is cleared FIRST and the camera moved LAST, so the map is already showing every source by
   * the time it starts flying to the default view.
   */
  function resetEverything() {
    if (tour.isActive()) tour.stop();
    clearSearch();
    clearFilters();
    resetTimeline();
    deselect();
    refresh();
    atlas.resetView();
  }

  return { showAllMatches, resetEverything };
}
