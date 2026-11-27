(function () {
  const root = "art/mem/";
  const videos = {
    pickle: root + "pickle.mp4",
    meeseeks: root + "meeseeks.mp4",
    snuffles: root + "snuffles.mp4",
    tiny: root + "tiny.mp4",
    butter: root + "butter.mp4",
    unity: root + "unity.mp4",
    simple: root + "simple.mp4",
    nimbus: root + "nimbus.mp4"
  };

  function own(chip) {
    if (!chip || !chip.id || String(chip.id).indexOf("y-") === 0) return "";
    return root + chip.id + ".jpg";
  }

  window.MEMORY_ART = {
    src(chip) {
      return own(chip);
    },
    video(chip) {
      if (!chip || !chip.id) return "";
      return videos[chip.id] || "";
    }
  };
})();
