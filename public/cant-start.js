// Old-style JavaScript on purpose: it must work where the app doesn't
(function () {
  function show() {
    var root = document.getElementById('root')
    var box = document.getElementById('cant-start')
    if (box && !(root && root.hasChildNodes())) box.hidden = false
  }
  window.addEventListener('error', show)
  window.addEventListener('load', function () { setTimeout(show, 4000) })
})()
