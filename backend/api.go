package main

import (
	"main/db"
	"main/util"
	"net/http"

	"github.com/labstack/echo/v4"
)

type api struct {
	db *db.Queries
}

func CreateAPI(db *db.Queries) api {
	return api{db}
}

func (a *api) getColorClasses(c echo.Context) error {
	util.Log.Info("request - get color classes")
	colorClasses, err := a.db.ListColorClasses(c.Request().Context())
	if err != nil {
		util.Log.Error("failed to read color classes from db")
		return echo.NewHTTPError(http.StatusInternalServerError, "failed to read color classes from db")
	}

	return c.JSON(http.StatusOK, colorClasses)
}
