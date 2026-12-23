// C-696: the buttons of an Android handheld (the Retroid Pocket 5 first), read by the app itself as C-263 does on iOS. The
// same onPad and onButton reach the game; onNav says every button by name, for moving through the companion, and onStick
// is the right stick. Each press is taken here, so Android's own focus and BACK never act on it a second time.
package ca.codemusic.daemons.pad

import android.app.Activity
import android.content.Context
import android.hardware.input.InputManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.InputDevice
import android.view.KeyEvent
import android.view.KeyboardShortcutGroup
import android.view.Menu
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.widget.EditText
import com.facebook.react.views.modal.ReactModalHostView
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.math.abs

private const val TAG = "DaemonsPad"
private const val PUSHED = 0.5f      // how far a stick or a trigger goes before it counts as pressed
private const val STILL = 0.18f      // a stick at rest is never quite at nothing

class DaemonsPadModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private val held = HashMap<String, MutableSet<String>>()   // a button, and what is holding it (a key, the hat, a stick)
  private var stickX = 0f
  private var stickY = 0f
  private var sticking = false
  private var full = false
  private var heard = false

  private val inputs get() = appContext.reactContext?.getSystemService(Context.INPUT_SERVICE) as? InputManager
  private val comings = object : InputManager.InputDeviceListener {
    override fun onInputDeviceAdded(id: Int) = tell()
    override fun onInputDeviceRemoved(id: Int) { letAll(); tell() }
    override fun onInputDeviceChanged(id: Int) = tell()
  }

  override fun definition() = ModuleDefinition {
    Name("DaemonsPad")
    Events("onPad", "onButton", "onNav", "onStick")
    OnStartObserving {
      main.post {
        inputs?.unregisterInputDeviceListener(comings)
        inputs?.registerInputDeviceListener(comings, main)
        listen()
        tell()
      }
    }
    OnDestroy { inputs?.unregisterInputDeviceListener(comings) }
    OnActivityEntersForeground { main.post { listen(); if (full) bars() } }
    OnActivityEntersBackground { main.post { letAll() } }
    Function("held") { pads().map { it.name } }
    Function("builtIn") { pads().any { Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || !it.isExternal } }
    Function("listenToWindows") { main.post { listen(); if (full) bars() }; Unit }
    Function("fullScreen") { on: Boolean -> main.post { full = on; bars() }; Unit }
  }

  private fun pads(): List<InputDevice> = InputDevice.getDeviceIds().toList().mapNotNull { InputDevice.getDevice(it) }
    .filter { !it.isVirtual && it.supportsSource(InputDevice.SOURCE_GAMEPAD) && it.hasKeys(KeyEvent.KEYCODE_BUTTON_A).first() }
  private fun tell() = sendEvent("onPad", mapOf("held" to pads().map { it.name }))

  // ---- the windows: the activity's, and one for each Modal React Native has open ----
  private fun windows(): List<Window> {
    val activity: Activity = appContext.currentActivity ?: return emptyList()
    val found = mutableListOf<Window>(activity.window)
    fun look(v: View) {
      if (v is ReactModalHostView) v.dialog?.window?.let { found.add(it) }
      if (v is ViewGroup) for (i in 0 until v.childCount) v.getChildAt(i)?.let { look(it) }
    }
    look(activity.window.decorView)
    return found
  }
  private fun listen() {
    val all = windows()
    if (all.isEmpty()) Log.i(TAG, "no window to listen to yet")
    all.forEach { w ->
      val now = w.callback
      if (now == null || now is Ears) return@forEach
      w.callback = Ears(now, w)
      Log.i(TAG, "listening to ${w.attributes.title}")
      // A finger, and then the d-pad: Android spends that first press on leaving touch mode, before any window hears it, and
      // lights a view of its own choosing. So the app is told the buttons are in use, and Android's light is put out.
      w.decorView.viewTreeObserver.addOnTouchModeChangeListener { touch -> if (!touch) sendEvent("onNav", mapOf("k" to "wake", "v" to 1)) }
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        w.decorView.viewTreeObserver.addOnGlobalFocusChangeListener { _, v -> v?.defaultFocusHighlightEnabled = false }
      }
    }
  }
  private fun bars() = windows().forEach { w ->
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      val c = w.insetsController ?: return@forEach
      if (full) {
        c.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        c.hide(WindowInsets.Type.systemBars())
      } else c.show(WindowInsets.Type.systemBars())
    } else {
      @Suppress("DEPRECATION")
      w.decorView.systemUiVisibility = if (full) View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_FULLSCREEN or
        View.SYSTEM_UI_FLAG_HIDE_NAVIGATION else View.SYSTEM_UI_FLAG_VISIBLE
    }
  }

  // ---- the buttons ----
  private fun nameOf(code: Int): String? = when (code) {
    KeyEvent.KEYCODE_DPAD_UP -> "up"
    KeyEvent.KEYCODE_DPAD_DOWN -> "down"
    KeyEvent.KEYCODE_DPAD_LEFT -> "left"
    KeyEvent.KEYCODE_DPAD_RIGHT -> "right"
    KeyEvent.KEYCODE_BUTTON_A, KeyEvent.KEYCODE_DPAD_CENTER -> "a"
    KeyEvent.KEYCODE_BUTTON_B -> "b"
    KeyEvent.KEYCODE_BUTTON_X -> "x"
    KeyEvent.KEYCODE_BUTTON_Y -> "y"
    KeyEvent.KEYCODE_BUTTON_L1 -> "l"
    KeyEvent.KEYCODE_BUTTON_R1 -> "r"
    KeyEvent.KEYCODE_BUTTON_L2 -> "l2"
    KeyEvent.KEYCODE_BUTTON_R2 -> "r2"
    KeyEvent.KEYCODE_BUTTON_START -> "start"
    KeyEvent.KEYCODE_BUTTON_SELECT -> "select"
    else -> null
  }
  // As EmulatorJS numbers the GBA's, and as the iOS half does; L2 and R2 are the app's own here (its menu, and the swap)
  private val game = mapOf("a" to 8, "b" to 0, "x" to 10, "y" to 11, "l" to 10, "r" to 11, "start" to 3, "select" to 2,
    "up" to 4, "down" to 5, "left" to 6, "right" to 7)

  private fun hold(k: String, by: String, on: Boolean) {
    val holding = held.getOrPut(k) { mutableSetOf() }
    val was = holding.isNotEmpty()
    if (on) holding.add(by) else holding.remove(by)
    if (was != holding.isNotEmpty()) say(k, on)
  }
  private fun say(k: String, on: Boolean) {
    val v = if (on) 1 else 0
    if (!heard) { heard = true; Log.i(TAG, "the first button: $k") }
    sendEvent("onNav", mapOf("k" to k, "v" to v))
    game[k]?.let { sendEvent("onButton", mapOf("b" to it, "v" to v)) }
  }
  private fun letAll() {
    held.filter { it.value.isNotEmpty() }.keys.toList().forEach { held[it]?.clear(); say(it, false) }
    stickX = 0f
    stickY = 0f
  }

  private fun key(e: KeyEvent, w: Window): Boolean {
    val k = nameOf(e.keyCode) ?: return false
    // a keyboard's arrows still move through the words of a field that is being typed in
    if (e.keyCode in KeyEvent.KEYCODE_DPAD_UP..KeyEvent.KEYCODE_DPAD_CENTER && !e.isFromSource(InputDevice.SOURCE_GAMEPAD)
      && w.currentFocus is EditText) return false
    val by = "key${e.keyCode}"
    if (e.action == KeyEvent.ACTION_DOWN && e.repeatCount == 0) {
      if (held[k]?.contains(by) == true) hold(k, by, false)      // let go in a window that closed before it heard
      hold(k, by, true)
    } else if (e.action == KeyEvent.ACTION_UP) hold(k, by, false)
    return true
  }

  private fun motion(e: MotionEvent): Boolean {
    if (!e.isFromSource(InputDevice.SOURCE_JOYSTICK) || e.actionMasked != MotionEvent.ACTION_MOVE) return false
    val pairs = listOf(Triple("hat", e.getAxisValue(MotionEvent.AXIS_HAT_X), e.getAxisValue(MotionEvent.AXIS_HAT_Y)),
      Triple("stick", e.getAxisValue(MotionEvent.AXIS_X), e.getAxisValue(MotionEvent.AXIS_Y)))
    for ((by, x, y) in pairs) {
      val flat = abs(x) >= abs(y)                              // a stick pushed aslant is one direction, not two
      val both = by == "hat"
      hold("left", by, x < -PUSHED && (flat || both))
      hold("right", by, x > PUSHED && (flat || both))
      hold("up", by, y < -PUSHED && (!flat || both))
      hold("down", by, y > PUSHED && (!flat || both))
    }
    hold("l2", "trigger", maxOf(e.getAxisValue(MotionEvent.AXIS_LTRIGGER), e.getAxisValue(MotionEvent.AXIS_BRAKE)) > PUSHED)
    hold("r2", "trigger", maxOf(e.getAxisValue(MotionEvent.AXIS_RTRIGGER), e.getAxisValue(MotionEvent.AXIS_GAS)) > PUSHED)
    stickX = e.getAxisValue(MotionEvent.AXIS_Z)
    stickY = e.getAxisValue(MotionEvent.AXIS_RZ)
    if (!sticking && pushed()) { sticking = true; main.post(push) }
    return true
  }
  private fun pushed() = abs(stickX) > STILL || abs(stickY) > STILL
  private val push = object : Runnable {                       // Android says a stick only when it moves; held still it goes on
    override fun run() {
      if (!pushed()) { sticking = false; return }
      sendEvent("onStick", mapOf("x" to stickX, "y" to stickY))
      main.postDelayed(this, 16)
    }
  }

  private inner class Ears(private val inner: Window.Callback, private val w: Window) : Window.Callback by inner {
    override fun dispatchKeyEvent(e: KeyEvent): Boolean = key(e, w) || inner.dispatchKeyEvent(e)
    override fun dispatchGenericMotionEvent(e: MotionEvent): Boolean = motion(e) || inner.dispatchGenericMotionEvent(e)
    // Kotlin's `by` leaves an interface's default methods behind: these two are handed on by hand
    override fun onProvideKeyboardShortcuts(data: MutableList<KeyboardShortcutGroup>?, menu: Menu?, deviceId: Int) =
      inner.onProvideKeyboardShortcuts(data, menu, deviceId)
    override fun onPointerCaptureChanged(hasCapture: Boolean) {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) inner.onPointerCaptureChanged(hasCapture)
    }
  }
}
