package restrictors

import (
	"slices"
	"strings"
)

// minecraft is the game itself. Its launchers stay open, because nobody plays in one.
var minecraft = Restrictor{
	Reward:  "minecraft",
	Android: []string{"com.mojang.minecraftpe", "com.mojang.minecrafttrialpe"},
	Windows: []string{"minecraft.windows.exe"},
	Window: func(w Window) bool {
		// The Java edition is started by Java itself, which other programs are too. What makes it a game is the
		// library that opens its window. Mod packs choose their own title, so that can't be all there is to it.
		return slices.Contains([]string{"javaw.exe", "java.exe"}, w.Program) &&
			(strings.HasPrefix(w.Title, "Minecraft") || w.Class == "GLFW30" || w.Class == "LWJGL")
	},
}
