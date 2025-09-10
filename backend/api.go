package main

import (
	"main/db"
	"main/util"
	"net/http"
	"strconv"
	"strings"

	"github.com/labstack/echo/v4"
)

type api struct {
	db *db.Queries
}

func CreateAPI(db *db.Queries) api {
	return api{db}
}

func (a *api) getCategories(c echo.Context) error {
	util.Log.Info("request - get categories")
	categories, err := a.db.ListCategories(c.Request().Context())
	if err != nil {
		util.Log.Error("request - get categories - failed to read from db" + err.Error())
		return failedDBReadError("categories", err)
	}

	return c.JSON(http.StatusOK, categories)
}

func (a *api) postCategory(c echo.Context) error {
	util.Log.Info("request - post category")

	// reading data from request
	var categoryData db.CreateCategoryParams
	if err := c.Bind(&categoryData); err != nil {
		util.Log.Error("request - post category - malformed JSON body - " + err.Error())
		return badJSONBodyError(err)
	}

	// validity checks
	if categoryData.Name == "" {
		util.Log.Error("request - post category - name must be specificed")
		return emptyFieldError("category", "name")
	}

	if categoryData.Color == "" {
		util.Log.Error("request - post category - color must be specificed")
		return emptyFieldError("category", "color")
	}

	// lowering the text
	categoryData.Name = strings.ToLower(categoryData.Name)
	categoryData.Color = strings.ToLower(categoryData.Color)

	// creating in db
	newCategory, err := a.db.CreateCategory(c.Request().Context(), categoryData)
	if err != nil {
		util.Log.Error("request - post category - failed to create category from db - " + err.Error())
		return failedDBCreateError("category", err)
	}
	util.Log.Infof("request - post category - created new category %s", newCategory.Name)

	// response
	return c.JSON(http.StatusCreated, newCategory)
}

func (a *api) putCategory(c echo.Context) error {
	util.Log.Info("request - put category")

	// reading id to be updated
	categoryIDStr := c.Param("id")
	categoryID, err := strconv.Atoi(categoryIDStr)
	if err != nil {
		util.Log.Error("request - put category - bad id param - " + err.Error())
		return badJSONBodyError(err)
	}

	// reading data from request
	var categoryData db.CreateCategoryParams
	if err := c.Bind(&categoryData); err != nil {
		util.Log.Error("request - put category - malformed JSON body - " + err.Error())
		return badJSONBodyError(err)
	}

	// validity checks
	if categoryData.Name == "" {
		util.Log.Error("request - put category - name must be specificed")
		return emptyFieldError("category", "name")
	}

	if categoryData.Color == "" {
		util.Log.Error("request - put category - color must be specificed")
		return emptyFieldError("category", "color")
	}

	// lowering the text
	categoryData.Name = strings.ToLower(categoryData.Name)
	categoryData.Color = strings.ToLower(categoryData.Color)

	// updating the row in the db
	newCategory, err := a.db.UpdateCategory(c.Request().Context(), db.UpdateCategoryParams{
		Name:  categoryData.Name,
		Color: categoryData.Color,
		ID:    int64(categoryID),
	})
	if err != nil {
		util.Log.Error("request - put category - failed to update category in db - " + err.Error())
		return failedDBUpdateError("category", err)
	}

	util.Log.Infof("request - put category - updated id %d to {%s, %s}", categoryID, newCategory.Name, newCategory.Color)

	// response
	return c.JSON(http.StatusOK, newCategory)
}

func (a *api) getSubjects(c echo.Context) error {
	util.Log.Info("request - get subjects")
	subjects, err := a.db.ListSubjects(c.Request().Context())
	if err != nil {
		util.Log.Error("request - get subjects - failed to read from db - " + err.Error())
		return failedDBReadError("subjects", err)
	}

	return c.JSON(http.StatusOK, subjects)
}

func (a *api) postSubject(c echo.Context) error {
	util.Log.Info("request - post subject")

	// reading data from request
	var subjectData db.CreateSubjectParams
	if err := c.Bind(&subjectData); err != nil {
		util.Log.Error("request - post subject - malformed JSON body - " + err.Error())
		return badJSONBodyError(err)
	}

	// validity checks
	if subjectData.Name == "" {
		util.Log.Error("request - post subject - name must be specified")
		return emptyFieldError("subject", "name")
	}

	// normalize
	subjectData.Name = strings.ToLower(subjectData.Name)

	// TODO: add a check to make sure the parent exists in the table if given

	// creating in db
	newSubject, err := a.db.CreateSubject(c.Request().Context(), subjectData)
	if err != nil {
		util.Log.Error("request - post subject - failed to create subject in db - " + err.Error())
		return failedDBCreateError("subject", err)
	}
	util.Log.Infof("request - post subject - created new subject %s", newSubject.Name)

	// response
	return c.JSON(http.StatusCreated, newSubject)
}

func (a *api) putSubject(c echo.Context) error {
	util.Log.Info("request - put subject")

	// reading id to be updated
	subjectIDStr := c.Param("id")
	subjectID, err := strconv.Atoi(subjectIDStr)
	if err != nil {
		util.Log.Error("request - put subject - bad id param - " + err.Error())
		return badJSONBodyError(err)
	}

	// reading data from request
	var subjectData db.CreateSubjectParams
	if err := c.Bind(&subjectData); err != nil {
		util.Log.Error("request - put subject - malformed JSON body - " + err.Error())
		return badJSONBodyError(err)
	}

	// validity checks
	if subjectData.Name == "" {
		util.Log.Error("request - put subject - name must be specified")
		return emptyFieldError("subject", "name")
	}
	// TODO: add a check to make sure the parent exists in the table if given

	// normalize
	subjectData.Name = strings.ToLower(subjectData.Name)

	// updating the row in the db
	newSubject, err := a.db.UpdateSubject(c.Request().Context(), db.UpdateSubjectParams{
		Name:            subjectData.Name,
		ParentSubjectID: subjectData.ParentSubjectID,
		ID:              int64(subjectID),
	})
	if err != nil {
		util.Log.Error("request - put subject - failed to update subject in db - " + err.Error())
		return failedDBUpdateError("subject", err)
	}

	util.Log.Infof("request - put subject - updated id %d to {%s, parent: %v}", subjectID, newSubject.Name, newSubject.ParentSubjectID)

	// response
	return c.JSON(http.StatusOK, newSubject)
}

func (a *api) getProperties(c echo.Context) error {
	util.Log.Info("request - get properties")
	properties, err := a.db.ListProperties(c.Request().Context())
	if err != nil {
		util.Log.Error("request - get properties - failed to read from db" + err.Error())
		return failedDBReadError("properties", err)
	}

	return c.JSON(http.StatusOK, properties)
}

func (a *api) postProperty(c echo.Context) error {
	util.Log.Info("request - post property")

	// reading data from request
	var propertyData db.CreatePropertyParams
	if err := c.Bind(&propertyData); err != nil {
		util.Log.Error("request - post property - malformed JSON body - " + err.Error())
		return badJSONBodyError(err)
	}

	// validity checks
	if propertyData.Name == "" {
		util.Log.Error("request - post property - name must be specified")
		return emptyFieldError("property", "name")
	}

	// lowering the text
	propertyData.Name = strings.ToLower(propertyData.Name)

	// creating in db
	newProperty, err := a.db.CreateProperty(c.Request().Context(), propertyData)
	if err != nil {
		util.Log.Error("request - post property - failed to create property from db - " + err.Error())
		return failedDBCreateError("property", err)
	}
	util.Log.Infof("request - post property - created new property %s", newProperty.Name)

	// response
	return c.JSON(http.StatusCreated, newProperty)
}

func (a *api) putProperty(c echo.Context) error {
	util.Log.Info("request - put property")

	// reading id to be updated
	propertyIDStr := c.Param("id")
	propertyID, err := strconv.Atoi(propertyIDStr)
	if err != nil {
		util.Log.Error("request - put property - bad id param - " + err.Error())
		return badJSONBodyError(err)
	}

	// reading data from request
	var propertyData db.CreatePropertyParams
	if err := c.Bind(&propertyData); err != nil {
		util.Log.Error("request - put property - malformed JSON body - " + err.Error())
		return badJSONBodyError(err)
	}

	// validity checks
	if propertyData.Name == "" {
		util.Log.Error("request - put property - name must be specified")
		return emptyFieldError("property", "name")
	}

	// lowering the text
	propertyData.Name = strings.ToLower(propertyData.Name)

	// updating the row in the db
	newProperty, err := a.db.UpdateProperty(c.Request().Context(), db.UpdatePropertyParams{
		Name: propertyData.Name,
		ID:   int64(propertyID),
	})
	if err != nil {
		util.Log.Error("request - put property - failed to update property in db - " + err.Error())
		return failedDBUpdateError("property", err)
	}

	util.Log.Infof("request - put property - updated id %d to {%s}", propertyID, newProperty.Name)

	// response
	return c.JSON(http.StatusOK, newProperty)
}

func (a *api) getPropertyValues(c echo.Context) error {
	util.Log.Info("request - get property values")
	propertyValues, err := a.db.ListPropertyValues(c.Request().Context())
	if err != nil {
		util.Log.Error("request - get property values - failed to read from db" + err.Error())
		return failedDBReadError("property values", err)
	}

	return c.JSON(http.StatusOK, propertyValues)
}

func (a *api) postPropertyValue(c echo.Context) error {
	util.Log.Info("request - post property value")

	// reading data from request
	var propertyValueData db.CreatePropertyValueParams
	if err := c.Bind(&propertyValueData); err != nil {
		util.Log.Error("request - post property value - malformed JSON body - " + err.Error())
		return badJSONBodyError(err)
	}

	// validity checks
	if propertyValueData.Value == "" {
		util.Log.Error("request - post property value - value must be specified")
		return emptyFieldError("property_value", "value")
	}

	if propertyValueData.Color == "" {
		util.Log.Error("request - post property value - color must be specified")
		return emptyFieldError("property_value", "color")
	}

	if propertyValueData.Priority < 0 {
		util.Log.Error("request - post property value - priority must be non-negative")
		return invalidFieldError("property_value", "priority")
	}

	if propertyValueData.PropertyID == 0 {
		util.Log.Error("request - post property value - property_id must be specified")
		return emptyFieldError("property_value", "property_id")
	}

	// normalize values
	propertyValueData.Value = strings.ToLower(propertyValueData.Value)
	propertyValueData.Color = strings.ToLower(propertyValueData.Color)

	// creating in db
	newPropertyValue, err := a.db.CreatePropertyValue(c.Request().Context(), propertyValueData)
	if err != nil {
		util.Log.Error("request - post property value - failed to create in db - " + err.Error())
		return failedDBCreateError("property_value", err)
	}
	util.Log.Infof("request - post property value - created new property value %s", newPropertyValue.Value)

	// response
	return c.JSON(http.StatusCreated, newPropertyValue)
}

func (a *api) putPropertyValue(c echo.Context) error {
	util.Log.Info("request - put property value")

	// reading id to be updated
	propertyValueIDStr := c.Param("id")
	propertyValueID, err := strconv.Atoi(propertyValueIDStr)
	if err != nil {
		util.Log.Error("request - put property value - bad id param - " + err.Error())
		return badJSONBodyError(err)
	}

	// reading data from request
	var propertyValueData db.CreatePropertyValueParams
	if err := c.Bind(&propertyValueData); err != nil {
		util.Log.Error("request - put property value - malformed JSON body - " + err.Error())
		return badJSONBodyError(err)
	}

	// validity checks
	if propertyValueData.Value == "" {
		util.Log.Error("request - put property value - value must be specified")
		return emptyFieldError("property_value", "value")
	}

	if propertyValueData.Color == "" {
		util.Log.Error("request - put property value - color must be specified")
		return emptyFieldError("property_value", "color")
	}

	if propertyValueData.Priority < 0 {
		util.Log.Error("request - put property value - priority must be non-negative")
		return invalidFieldError("property_value", "priority")
	}

	if propertyValueData.PropertyID == 0 {
		util.Log.Error("request - put property value - property_id must be specified")
		return emptyFieldError("property_value", "property_id")
	}

	// normalize values
	propertyValueData.Value = strings.ToLower(propertyValueData.Value)
	propertyValueData.Color = strings.ToLower(propertyValueData.Color)

	// updating the row in the db
	updatedPropertyValue, err := a.db.UpdatePropertyValue(
		c.Request().Context(),
		db.UpdatePropertyValueParams{
			Value:      propertyValueData.Value,
			Priority:   propertyValueData.Priority,
			PropertyID: propertyValueData.PropertyID,
			Color:      propertyValueData.Color,
			XpModifier: propertyValueData.XpModifier,
			IsComplete: propertyValueData.IsComplete,
			ID:         int64(propertyValueID),
		},
	)
	if err != nil {
		util.Log.Error("request - put property value - failed to update in db - " + err.Error())
		return failedDBUpdateError("property_value", err)
	}

	util.Log.Infof(
		"request - put property value - updated id %d to {value:%s, priority:%d, property_id:%d, color:%s, xp_modifier:%f, is_complete:%t}",
		propertyValueID,
		updatedPropertyValue.Value,
		updatedPropertyValue.Priority,
		updatedPropertyValue.PropertyID,
		updatedPropertyValue.Color,
		updatedPropertyValue.XpModifier,
		updatedPropertyValue.IsComplete,
	)

	// response
	return c.JSON(http.StatusOK, updatedPropertyValue)
}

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
