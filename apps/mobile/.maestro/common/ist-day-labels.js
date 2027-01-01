// Civil day labels as the product writes them: "Thu 31 Dec", or "Thu 31 Dec 2026"
// when that day is not in the current IST year. Maestro flows tap the day strip
// by this label. Keep ES5: Maestro's JS engine has no imports.
(function () {
  var NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var nowIst = Date.now() + 5.5 * 3600 * 1000;
  var nowYear = new Date(nowIst).getUTCFullYear();

  function label(offsetDays) {
    var d = new Date(nowIst + offsetDays * 86400 * 1000);
    var text =
      NAMES[d.getUTCDay()] + " " + d.getUTCDate() + " " + MONTHS[d.getUTCMonth()];
    if (d.getUTCFullYear() !== nowYear) text += " " + d.getUTCFullYear();
    return text;
  }

  output.yesterday = label(-1);
  output.day1 = label(-1);
  output.day2 = label(-2);
  output.tomorrow = label(1);
})();
