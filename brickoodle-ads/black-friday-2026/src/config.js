// The Black Friday offer line, shown on every ad when it is not empty.
// Set it here, or per build with:  OFFER="40% OFF EVERYTHING · TODAY ONLY" ./build.sh
window.OFFER = "";
{
  const q = new URLSearchParams(location.search).get("offer");
  if (q) window.OFFER = q;
}
