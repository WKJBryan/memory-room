(function () {
  const root = "art/mem/";
  const file = {};
  [
    "garage", "citadel", "house", "bird", "school", "pickle", "ocean", "federation",
    "diane", "council", "meeseeks", "dog", "hive", "heroes", "battery", "pocket",
    "wedding", "therapy", "oval", "swing", "cockpit", "butter", "vials", "field"
  ].forEach((key) => {
    file[key] = root + key + ".jpg";
  });

  const reel = {
    c137: ["garage", "diane", "house", "federation"],
    prime: ["diane", "garage", "citadel"],
    doofus: ["house", "citadel"],
    evilrick: ["council", "citadel"],
    toxicrick: ["garage", "house"],
    pickle: ["pickle", "therapy", "garage"],
    simple: ["swing", "citadel"],
    tiny: ["school", "garage"],
    coprick: ["citadel", "federation"],
    seal: ["federation", "citadel"],
    scientist: ["citadel", "garage"],
    ricktiminus: ["council", "citadel"],
    zeta: ["council", "citadel"],
    maximums: ["citadel", "council"],
    morty: ["garage", "school", "house"],
    evilmorty: ["council", "citadel", "garage"],
    mortyjr: ["field", "school"],
    campaign: ["citadel", "council"],
    copmorty: ["citadel", "school"],
    slick: ["school", "citadel"],
    bigmorty: ["citadel"],
    toxicmorty: ["house", "garage"],
    academy: ["school", "citadel"],
    beth: ["house", "swing", "diane"],
    spacebeth: ["cockpit", "federation", "house"],
    summer: ["school", "house"],
    jerry: ["house", "meeseeks"],
    diane: ["diane", "swing", "house"],
    gary: ["house"],
    hemorrhage: ["pocket", "house"],
    birdperson: ["bird", "wedding"],
    phoenix: ["federation", "bird"],
    squanchy: ["bird", "wedding"],
    tammy: ["wedding", "federation"],
    unity: ["hive"],
    jessica: ["school"],
    poopy: ["house"],
    wong: ["therapy", "pickle"],
    terry: ["pocket", "house"],
    snuffles: ["dog", "house"],
    kmichael: ["federation"],
    gearhead: ["battery", "butter"],
    lincler: ["garage"],
    meeseeks: ["meeseeks", "house"],
    goldenfold: ["school"],
    principal: ["school"],
    gene: ["school"],
    president: ["oval", "garage"],
    nimbus: ["ocean"],
    planetina: ["heroes", "pocket"],
    storylord: ["pocket", "garage"],
    noob: ["citadel"],
    revolio: ["battery"],
    zeep: ["battery"],
    kyle: ["battery"],
    bloom: ["battery", "pocket"],
    jellybean: ["vials", "meeseeks"],
    fart: ["hive", "federation"],
    beta7: ["hive"],
    icet: ["heroes"],
    needful: ["oval", "house"],
    jaguar: ["federation"],
    slow: ["garage", "citadel"],
    supernova: ["heroes"],
    rails: ["heroes"],
    crocubot: ["heroes"],
    million: ["heroes"],
    vance: ["heroes"],
    glootie: ["ocean"],
    butter: ["butter"],
    ants: ["federation"],
    arthricia: ["federation", "pocket"],
    lucy: ["house"],
    ethan: ["school"],
    tricia: ["school"],
    haps: ["school"],
    tinkles: ["pocket"],
    raptor: ["pocket"],
    feratu: ["school"],
    heistotron: ["butter", "federation"],
    cornvelious: ["federation"],
    council: ["council", "citadel"],
    citadel: ["citadel", "council"],
    federation: ["federation"],
    blowers: ["vials", "garage"]
  };

  const rules = [
    [/mind blower|colored vial|helmet/, "vials"],
    [/pickle/, "pickle"],
    [/meeseeks/, "meeseeks"],
    [/froopy|hemorrhage|fairy/, "pocket"],
    [/birdperson|squanch|phoenix|wedding/, "bird"],
    [/unity|hive/, "hive"],
    [/citadel|council|mortytown|academy/, "citadel"],
    [/federation|gromflomite|customs/, "federation"],
    [/ocean|nimbus/, "ocean"],
    [/school|jessica|goldenfold|principal|hallway/, "school"],
    [/snuffle|snowball/, "dog"],
    [/vindicator|supernova/, "heroes"],
    [/microverse|zeep|battery/, "battery"],
    [/therap|wong/, "therapy"],
    [/president/, "oval"],
    [/swing|wafer/, "swing"],
    [/space beth/, "cockpit"],
    [/butter/, "butter"],
    [/diane/, "diane"],
    [/portal|garage/, "garage"],
    [/beth|jerry|summer|kitchen/, "house"]
  ];

  const kind = { Rick: "garage", Morty: "school", Family: "house", Other: "federation" };

  function list(chip) {
    if (!chip) return [file.garage];
    if (reel[chip.id]) return reel[chip.id].map((key) => file[key]);
    const blob = [chip.name, chip.short, chip.line, chip.story].join(" ").toLowerCase();
    for (let i = 0; i < rules.length; i += 1) {
      if (rules[i][0].test(blob)) return [file[rules[i][1]]];
    }
    return [file[kind[chip.kind] || "garage"]];
  }

  window.MEMORY_ART = {
    src(chip, index) {
      const frames = list(chip);
      const n = frames.length || 1;
      const i = ((index || 0) % n + n) % n;
      return frames[i];
    }
  };
})();
