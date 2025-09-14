package main

import (
	"net/http"

	"github.com/labstack/echo/v4"
)

func failedDBReadError(resource string, err error) error {
	return echo.NewHTTPError(http.StatusInternalServerError, "failed to read "+resource+" from db - "+err.Error())
}

func failedDBCreateError(resource string, err error) error {
	return echo.NewHTTPError(http.StatusInternalServerError, "failed to create "+resource+" - "+err.Error())
}

func failedDBUpdateError(resource string, err error) error {
	return echo.NewHTTPError(http.StatusInternalServerError, "failed to update "+resource+" - "+err.Error())
}

func badJSONBodyError(err error) error {
	return echo.NewHTTPError(http.StatusBadRequest, "malformed JSON body - "+err.Error())
}

func emptyFieldError(resource string, field string) error {
	return echo.NewHTTPError(http.StatusUnprocessableEntity, field+" is missing from  "+resource+" request")
}

func invalidFieldError(paramName string, paramValue string) error {
	return echo.NewHTTPError(http.StatusBadRequest, paramName+" "+paramValue+"is invalid")
}

func badParamError(paramName string, paramValue string) error {
	return echo.NewHTTPError(http.StatusBadRequest, paramName+" "+paramValue+"is incorrect, expecting number")
}

func badResourceError(resourceName string) error {
	return echo.NewHTTPError(http.StatusBadRequest, "request - get "+resourceName+" - requesting resource that doesn't exist")
}
