package device

import (
	"errors"
	"fmt"
	"runtime"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

// This is the part of Windows that lets a screen reader see what is on the screen (UI Automation). Any browser shows
// its tabs and the address of its page there, and nobody has to install anything in it.

var (
	ole32         = windows.NewLazySystemDLL("ole32.dll")
	oleaut32      = windows.NewLazySystemDLL("oleaut32.dll")
	createObject  = ole32.NewProc("CoCreateInstance")
	clearVariant  = oleaut32.NewProc("VariantClear")
	automation    = windows.GUID{Data1: 0xe22ad333, Data2: 0xb25f, Data3: 0x460c, Data4: [8]byte{0x83, 0xd0, 0x05, 0x81, 0x10, 0x73, 0x95, 0xc9}}
	automation2   = windows.GUID{Data1: 0x34723aff, Data2: 0x0c9d, Data3: 0x49d0, Data4: [8]byte{0x98, 0x96, 0x7a, 0xb5, 0x2d, 0xf8, 0xcd, 0x8a}}
	selectPattern = windows.GUID{Data1: 0xa8efa66a, Data2: 0x0fda, Data3: 0x421a, Data4: [8]byte{0x91, 0x94, 0x38, 0x02, 0x1f, 0x35, 0x78, 0xea}}
	legacyPattern = windows.GUID{Data1: 0x828055ad, Data2: 0x355b, Data3: 0x4435, Data4: [8]byte{0x86, 0xd5, 0x3b, 0x51, 0xc1, 0x4a, 0x9b, 0x1b}}
)

const (
	// What a property or a kind of control is called in UIAutomationClient.h.
	propType, propName, propValue, propSelected    = 30003, 30005, 30045, 30079
	kindTab, kindTabItem, kindDocument, kindWindow = 50018, 50019, 50030, 50032
	patternSelect, patternLegacy                   = 10010, 10018
	children, descendants                          = 2, 4

	// A browser that hangs is left alone after this many milliseconds.
	screenPatience = 1000
	// The frame of a browser is no deeper than this. Its pages are never looked into.
	maxDepth = 14
)

var errGone = errors.New("it isn't on the screen any more")

// object is anything that Windows hands out. Its methods have numbers, in the order of UIAutomationClient.h.
type object struct{ methods *[64]uintptr }

func (o *object) call(method int, args ...uintptr) error {
	if o == nil {
		return errGone
	}
	code, _, _ := syscall.SyscallN(o.methods[method], append([]uintptr{uintptr(unsafe.Pointer(o))}, args...)...)
	if int32(code) < 0 {
		return fmt.Errorf("windows said %#x", uint32(code))
	}
	return nil
}

func (o *object) release() {
	if o != nil {
		_ = o.call(2)
	}
}

// get calls a method whose last argument is where to put another object. There may be none.
func (o *object) get(method int, args ...uintptr) *object {
	var out *object
	if o.call(method, append(args, uintptr(unsafe.Pointer(&out)))...) != nil {
		return nil
	}
	return out
}

// variant is a value of any kind.
type variant struct {
	kind  uint16
	_     [3]uint16
	value [2]uintptr
}

func number(n int) *variant { return &variant{kind: 3, value: [2]uintptr{uintptr(n)}} }

func (v *variant) text() string {
	if v.kind != 8 || v.value[0] == 0 {
		return ""
	}
	return windows.UTF16PtrToString(*(**uint16)(unsafe.Pointer(&v.value[0])))
}

func (v *variant) number() int { return int(int32(v.value[0])) }

func (v *variant) yes() bool { return v.kind == 11 && int16(v.value[0]) != 0 }

// screen belongs to one thread.
type screen struct {
	root  *object
	all   *object
	tabs  *object
	cache *object
}

// openScreen ties the goroutine to its thread for good.
func openScreen() (*screen, error) {
	runtime.LockOSThread()
	if err := windows.CoInitializeEx(0, windows.COINIT_MULTITHREADED); err != nil && !errors.Is(err, syscall.Errno(1)) {
		return nil, err
	}
	s := &screen{}
	code, _, _ := createObject.Call(uintptr(unsafe.Pointer(&automation)), 0, windows.CLSCTX_INPROC_SERVER, uintptr(unsafe.Pointer(&automation2)), uintptr(unsafe.Pointer(&s.root)))
	if int32(code) < 0 || s.root == nil {
		return nil, fmt.Errorf("windows doesn't show what is on the screen: %#x", uint32(code))
	}
	_ = s.root.call(59, 0) // Never take the focus.
	_ = s.root.call(61, screenPatience)
	_ = s.root.call(63, screenPatience)
	s.all = s.root.get(21)
	s.tabs = s.root.get(23, propType, uintptr(unsafe.Pointer(number(kindTabItem))))
	if s.cache = s.root.get(20); s.cache == nil || s.all == nil || s.tabs == nil {
		return nil, errors.New("windows doesn't search the screen")
	}
	for _, p := range []uintptr{propType, propName, propValue, propSelected} {
		if err := s.cache.call(3, p); err != nil {
			return nil, err
		}
	}
	return s, nil
}

// cached reads a property that find has fetched already.
func (o *object) cached(property uintptr, use func(v *variant)) {
	var v variant
	if o.call(12, property, uintptr(unsafe.Pointer(&v))) != nil {
		return
	}
	use(&v)
	clearVariant.Call(uintptr(unsafe.Pointer(&v)))
}

// find returns what is in an element, with what the cache asks for already read. Whoever calls it releases them.
func (s *screen) find(in *object, scope uintptr, what *object) []*object {
	list := in.get(8, scope, uintptr(unsafe.Pointer(what)), uintptr(unsafe.Pointer(s.cache)))
	if list == nil {
		return nil
	}
	defer list.release()
	var n int32
	if list.call(3, uintptr(unsafe.Pointer(&n))) != nil {
		return nil
	}
	var out []*object
	for i := range n {
		if o := list.get(4, uintptr(i)); o != nil {
			out = append(out, o)
		}
	}
	return out
}

// frame is what a browser shows, without what is on its pages.
type frame struct {
	// pages are the addresses of every page in the window. There can be several, next to each other.
	pages []string
	// strip holds the tabs. A window without any has none.
	strip *object
}

// frame looks for the pages and the tabs of a window. Full screen changes nothing about its page, and neither does
// whatever somebody types into the address bar.
func (s *screen) frame(hwnd uintptr) frame {
	var f frame
	if top := s.root.get(6, hwnd); top != nil {
		s.search(top, &f, maxDepth)
		top.release()
	}
	return f
}

func (s *screen) search(in *object, f *frame, depth int) {
	for _, o := range s.find(in, children, s.all) {
		var kind int
		o.cached(propType, func(v *variant) { kind = v.number() })
		switch {
		case kind == kindDocument:
			o.cached(propValue, func(v *variant) { f.pages = append(f.pages, v.text()) })
		case kind == kindWindow:
			// A question or a menu that belongs to the browser. In some of them the browser is found again.
		case kind == kindTab && f.strip == nil:
			f.strip = o
			continue
		case depth > 0:
			s.search(o, f, depth-1)
		}
		o.release()
	}
}

// tab is one of a browser's tabs.
type tab struct {
	item     *object
	name     string
	selected bool
}

// tabsIn returns what is in a strip. Whoever calls it releases the items.
func (s *screen) tabsIn(strip *object) []tab {
	var out []tab
	for _, o := range s.find(strip, descendants, s.tabs) {
		t := tab{item: o}
		o.cached(propName, func(v *variant) { t.name = v.text() })
		o.cached(propSelected, func(v *variant) { t.selected = v.yes() })
		out = append(out, t)
	}
	return out
}

// choose brings a tab to the front of its own window.
func (t tab) choose() {
	if p := t.item.get(14, patternSelect, uintptr(unsafe.Pointer(&selectPattern))); p != nil {
		_ = p.call(3)
		p.release()
	}
	// Older browsers only know what a click does.
	if p := t.item.get(14, patternLegacy, uintptr(unsafe.Pointer(&legacyPattern))); p != nil {
		_ = p.call(4)
		p.release()
	}
}
