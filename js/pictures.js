(function () {
  const root = "art/mem/";
  const videos = {};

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
