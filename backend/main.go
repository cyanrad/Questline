package main

import (
	"context"
	"fmt"
	"main/db"
	"main/util"
	"strconv"

	"github.com/labstack/echo/v4"
	"github.com/labstack/echo/v4/middleware"
	_ "github.com/mattn/go-sqlite3"
)

func main() {
	fmt.Println("Starting...")

	// Loading environment configs like port and file paths
	util.InitConfig()

	util.Log.Info("Connecting to database...")
	database := CreateDatabase()
	defer database.Conn.Close()
	util.Log.Info("Connected to database")

	ctx := context.Background()
	runServer(ctx, database.Queries)
}

func runServer(_ context.Context, queries *db.Queries) {
	e := echo.New()
	a := CreateAPI(queries)

	// TODO: this should be updated with the server's domain at some point
	e.Use(middleware.CORS())

	// serving svelte frontend build
	e.Static("/", util.FRONTEND_PATH)

	e.GET("/resource/:resource", a.getResource)
	e.POST("/resource/:resource", a.postResource)
	e.PUT("/resource/:resource/:id", a.putResource)

	// starting server with logging
	fmt.Println("Starting XP :)")
	e.Logger.Fatal(e.Start(":" + strconv.Itoa(util.PORT)))
}
