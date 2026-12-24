package drawing

import (
	"encoding/xml"
	"errors"
	"io"
	"strings"
	"testing"
)

func TestCleanKeepsShapes(t *testing.T) {
	in := ` <!-- a stool --><g transform="translate(3 4) rotate(-12.5, 1 2)"><path fill="#C0583A" d="M0 0L10 0Q1.5-2 3e1 4Z"/></g><rect x=".5" y="-2" width="10" height="4" fill="#abc"></rect>`
	got, err := Clean(in, 1)
	want := `<g><g transform="translate(3 4) rotate(-12.5, 1 2)"><path fill="#C0583A" d="M0 0L10 0Q1.5-2 3e1 4Z"></path></g><rect x=".5" y="-2" width="10" height="4" fill="#abc"></rect></g>`
	if err != nil || got != want {
		t.Errorf("got %s, %v", got, err)
	}
}

func TestCleanRefusesEverythingElse(t *testing.T) {
	ok := `<rect x="1" y="1" width="1" height="1"/>`
	for name, in := range map[string]string{
		"script":            ok + `<script>alert(1)</script>`,
		"image":             `<image href="https://x.y/z.png"/>`,
		"foreign object":    `<foreignObject><div/></foreignObject>`,
		"use":               `<use href="#a"/>`,
		"animation":         `<rect><animate attributeName="x"/></rect>`,
		"handler":           `<rect onload="alert(1)"/>`,
		"style":             `<rect style="fill:url(//x.y)"/>`,
		"paint server":      `<rect fill="url(#a)"/>`,
		"remote paint":      `<rect fill="url(https://x.y/a.svg#b)"/>`,
		"link":              `<path xlink:href="//x"/>`,
		"namespace":         `<x:rect xmlns:x="http://evil"/>`,
		"new namespace":     `<g xmlns="http://www.w3.org/1999/xhtml"/>`,
		"text":              `<g>hello</g>`,
		"entity":            `<g>&evil;</g>`,
		"doctype":           `<!DOCTYPE a [<!ENTITY b "c">]>`,
		"instruction":       `<?xml-stylesheet href="//x"?>`,
		"cdata":             `<g><![CDATA[<script/>]]></g>`,
		"breaking out":      `</g></svg><script/><svg><g>`,
		"quote in value":    `<rect fill='#fff" onload="x'/>`,
		"function":          `<g transform="url(#a)"/>`,
		"unclosed":          `<g><rect/>`,
		"nested to no end":  strings.Repeat("<g>", 40) + ok + strings.Repeat("</g>", 40),
		"far too many":      strings.Repeat(ok, 600),
		"far too long":      `<path d="` + strings.Repeat("M1 1", 20_000) + `"/>`,
		"nothing at all":    ``,
		"number with units": `<rect width="100vw"/>`,
	} {
		if got, err := Clean(in, 1); err == nil {
			t.Errorf("%s was accepted as %s", name, got)
		}
	}
}

// wellFormed fails unless a finished picture can be read as XML to the end.
func wellFormed(t *testing.T, picture string) {
	t.Helper()
	d := xml.NewDecoder(strings.NewReader(picture))
	for {
		if _, err := d.Token(); errors.Is(err, io.EOF) {
			return
		} else if err != nil {
			t.Fatalf("not a picture: %v", err)
		}
	}
}

func TestFurniture(t *testing.T) {
	shapes, err := Clean(`<rect width="100" height="50" fill="#c0583a"/>`, 1)
	if err != nil {
		t.Fatal(err)
	}
	picture := Furniture(100, 50, shapes, 7)
	wellFormed(t, picture)
	// 100 and 50 cm with a rim of 3, at 4 pixels each.
	if !strings.Contains(picture, `width="424" height="224" viewBox="-3 -3 106 56"`) {
		t.Errorf("it is %s", picture[:120])
	}
}

func TestEveryMedalCanBeStruck(t *testing.T) {
	const emblem = "M100 100L400 100L250 400Z"
	for _, form := range append(append([]string{}, Medals...), Trophies...) {
		for _, metal := range Metals {
			picture, err := Medal(form, metal, [2]string{"#3f7f7a", "#E9CF98"}, emblem, 3)
			if err != nil {
				t.Fatal(err)
			}
			wellFormed(t, picture)
			if strings.ContainsAny(picture, "{}") || strings.Contains(picture, "EMBLEM") || strings.Count(picture, emblem) != 3 {
				t.Errorf("a %s of %s is unfinished", form, metal)
			}
		}
	}
	for name, bad := range map[string]func() (string, error){
		"form":   func() (string, error) { return Medal("cube", "gold", [2]string{"#000000", "#000000"}, emblem, 1) },
		"metal":  func() (string, error) { return Medal("cup", "cheese", [2]string{"#000000", "#000000"}, emblem, 1) },
		"ribbon": func() (string, error) { return Medal("round", "gold", [2]string{`red" x="`, "#000000"}, emblem, 1) },
		"emblem": func() (string, error) {
			return Medal("round", "gold", [2]string{"#000000", "#000000"}, `M0 0"/><script/>`, 1)
		},
	} {
		if _, err := bad(); err == nil {
			t.Errorf("a bad %s was accepted", name)
		}
	}
	if got := shade("#ffffff"); got != "#c8c3c9" {
		t.Errorf("white in the shade is %s", got)
	}
}
