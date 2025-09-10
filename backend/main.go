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

func runServer(ctx context.Context, queries *db.Queries) {
	e := echo.New()
	a := CreateAPI(queries)

	// TODO: this should be updated with the server's domain at some point
	e.Use(middleware.CORS())

	// serving svelte frontend build
	e.Static("/", util.FRONTEND_PATH)

	e.GET("/categories", a.getCategories)
	e.POST("/categories", a.postCategory)
	e.PUT("/categories/:id", a.putCategory)
	e.GET("/subjects", a.getSubjects)
	e.POST("/subjects", a.postSubject)
	e.PUT("/subjects/:id", a.putSubject)
	e.GET("/properties", a.getProperties)
	e.POST("/properties", a.postProperty)
	e.PUT("/properties/:id", a.putProperty)
	e.GET("/property-values", a.getPropertyValues)
	e.POST("/property-values", a.postPropertyValue)
	e.PUT("/property-values/:id", a.putPropertyValue)

	// starting server with logging
	fmt.Println("Starting XP :)")
	e.Logger.Fatal(e.Start(":" + strconv.Itoa(util.PORT)))
}
