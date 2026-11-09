//go:build js && wasm

// Exposes the Monkey interpreter from github.com/MahmoudHilani/GoInterpreter
// to JavaScript. Rebuild with `npm run build:monkey`.
package main

import (
	"fmt"
	"strings"
	"syscall/js"

	"github.com/MahmoudHilani/GoInterpreter/test/src/monkey/evaluator"
	"github.com/MahmoudHilani/GoInterpreter/test/src/monkey/lexer"
	"github.com/MahmoudHilani/GoInterpreter/test/src/monkey/object"
	"github.com/MahmoudHilani/GoInterpreter/test/src/monkey/parser"
)

func main() {
	env := object.NewEnvironment()

	js.Global().Set("monkeyRun", js.FuncOf(func(_ js.Value, args []js.Value) (reply any) {
		defer func() {
			if failure := recover(); failure != nil {
				reply = map[string]any{"kind": "error", "text": fmt.Sprint(failure)}
			}
		}()

		p := parser.New(lexer.New(args[0].String()))
		program := p.ParseProgram()
		if errors := p.Errors(); len(errors) != 0 {
			return map[string]any{"kind": "error", "text": strings.Join(errors, "\n")}
		}

		evaluated := evaluator.Eval(program, env)
		if evaluated == nil {
			return map[string]any{"kind": "empty", "text": ""}
		}
		if evaluated.Type() == object.ERROR_OBJ {
			return map[string]any{"kind": "error", "text": evaluated.Inspect()}
		}
		return map[string]any{"kind": "value", "text": evaluated.Inspect()}
	}))

	select {}
}
