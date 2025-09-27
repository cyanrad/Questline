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

func (a *api) getResource(c echo.Context) error {
	// Reading resource type from path parameter
	resourceName := c.Param("resource")

	util.Log.Infof("request - get %s", resourceName)

	var result any
	var err error

	// Switch based on resource type
	switch resourceName {
	case "projects":
		result, err = a.db.ListProjects(c.Request().Context())
	case "tasks":
		result, err = a.db.ListTasks(c.Request().Context())
	case "categories":
		result, err = a.db.ListCategories(c.Request().Context())
	case "properties":
		result, err = a.db.ListProperties(c.Request().Context())
	case "property-values":
		result, err = a.db.ListPropertyValues(c.Request().Context())
	case "subjects":
		result, err = a.db.ListSubjects(c.Request().Context())
	case "subject-percs":
		result, err = a.db.ListSubjectPercs(c.Request().Context())
	case "levels":
		result, err = a.db.ListLevels(c.Request().Context())
	default:
		util.Log.Warningf("request - get %s - requesting resource that doesn't exist", resourceName)
		return badResourceError(resourceName)
	}

	if err != nil {
		util.Log.Errorf("request - get %s - failed to read from db: %v", resourceName, err)
		return failedDBReadError(resourceName, err)
	}

	return c.JSON(http.StatusOK, result)
}

func (a *api) postResource(c echo.Context) error {
	resourceName := c.Param("resource")
	util.Log.Infof("request - post %s", resourceName)

	var result any
	var err error

	switch resourceName {
	case "categories":
		var categoryData db.CreateCategoryParams
		if err := c.Bind(&categoryData); err != nil {
			util.Log.Errorf("request - post %s - malformed JSON body - %s", resourceName, err.Error())
			return badJSONBodyError(err)
		}

		if categoryData.Name == "" {
			util.Log.Errorf("request - post %s - name must be specified", resourceName)
			return emptyFieldError(resourceName, "name")
		}
		if categoryData.Color == "" {
			util.Log.Errorf("request - post %s - color must be specified", resourceName)
			return emptyFieldError(resourceName, "color")
		}

		result, err = a.db.CreateCategory(c.Request().Context(), categoryData)

	case "properties":
		var propertyData db.CreatePropertyParams
		if err := c.Bind(&propertyData); err != nil {
			util.Log.Errorf("request - post %s - malformed JSON body - %s", resourceName, err.Error())
			return badJSONBodyError(err)
		}

		if propertyData.Name == "" {
			util.Log.Errorf("request - post %s - name must be specified", resourceName)
			return emptyFieldError(resourceName, "name")
		}

		result, err = a.db.CreateProperty(c.Request().Context(), propertyData)

	case "property-values":
		var propertyValueData db.CreatePropertyValueParams
		if err := c.Bind(&propertyValueData); err != nil {
			util.Log.Errorf("request - post %s - malformed JSON body - %s", resourceName, err.Error())
			return badJSONBodyError(err)
		}

		if propertyValueData.Value == "" {
			util.Log.Errorf("request - post %s - value must be specified", resourceName)
			return emptyFieldError(resourceName, "value")
		}
		if propertyValueData.PropertyID == 0 {
			util.Log.Errorf("request - post %s - property_id must be specified", resourceName)
			return emptyFieldError(resourceName, "property_id")
		}
		if propertyValueData.Color == "" {
			util.Log.Errorf("request - post %s - color must be specified", resourceName)
			return emptyFieldError(resourceName, "color")
		}

		result, err = a.db.CreatePropertyValue(c.Request().Context(), propertyValueData)

	case "subjects":
		var subjectData db.CreateSubjectParams
		if err := c.Bind(&subjectData); err != nil {
			util.Log.Errorf("request - post %s - malformed JSON body - %s", resourceName, err.Error())
			return badJSONBodyError(err)
		}

		if subjectData.Name == "" {
			util.Log.Errorf("request - post %s - name must be specified", resourceName)
			return emptyFieldError(resourceName, "name")
		}

		result, err = a.db.CreateSubject(c.Request().Context(), subjectData)

	case "projects":
		// Custom struct to handle the API format
		var projectRequest struct {
			Name             string  `json:"name"`
			CategoryID       *int64  `json:"categoryId"`
			PropertyValueIDs []int64 `json:"propertyValueIds"`
		}

		if err := c.Bind(&projectRequest); err != nil {
			util.Log.Errorf("request - post %s - malformed JSON body - %s", resourceName, err.Error())
			return badJSONBodyError(err)
		}

		if projectRequest.Name == "" {
			util.Log.Errorf("request - post %s - name must be specified", resourceName)
			return emptyFieldError(resourceName, "name")
		}
		if projectRequest.CategoryID == nil {
			util.Log.Errorf("request - post %s - category_id must be specified", resourceName)
			return emptyFieldError(resourceName, "category_id")
		}

		// Create the project first
		project, err := a.db.CreateProject(c.Request().Context(), db.CreateProjectParams{
			Name:       projectRequest.Name,
			CategoryID: projectRequest.CategoryID,
		})
		if err != nil {
			util.Log.Errorf("request - post %s - failed to create project - %s", resourceName, err.Error())
			return failedDBCreateError(resourceName, err)
		}

		// Create project_property_values relationships
		for _, propertyValueID := range projectRequest.PropertyValueIDs {
			_, err := a.db.CreateProjectPropertyValue(c.Request().Context(), db.CreateProjectPropertyValueParams{
				ProjectID:       project.ID,
				PropertyValueID: propertyValueID,
			})
			if err != nil {
				util.Log.Errorf("request - post %s - failed to create project_property_value - %s", resourceName, err.Error())
				return failedDBCreateError("project_property_value", err)
			}
			util.Log.Debugf("request - post %s - project property value created successfully", resourceName)
		}

		result = project
	case "tasks":
		// Struct to map incoming JSON
		var taskRequest struct {
			Title            string   `json:"title"`
			Description      *string  `json:"description"`
			ProjectID        int64    `json:"projectId"`
			PropertyValueIDs []int64  `json:"propertyValueIds"`
			SubjectPercIDs   []string `json:"subjectPercIds"` // format: "subjectId-perc"
			ActiveEffort     float64  `json:"activeEffort"`
		}

		if err := c.Bind(&taskRequest); err != nil {
			util.Log.Errorf("request - post %s - malformed JSON body - %s", resourceName, err.Error())
			return badJSONBodyError(err)
		}

		// Basic validations
		if taskRequest.Title == "" {
			util.Log.Errorf("request - post %s - title must be specified", resourceName)
			return emptyFieldError(resourceName, "title")
		}

		// Create task
		task, err := a.db.CreateTask(c.Request().Context(), db.CreateTaskParams{
			Title:        taskRequest.Title,
			Description:  taskRequest.Description,
			ProjectID:    taskRequest.ProjectID,
			ActiveEffort: taskRequest.ActiveEffort,
		})
		if err != nil {
			util.Log.Errorf("request - post %s - failed to create task - %s", resourceName, err.Error())
			return failedDBCreateError(resourceName, err)
		}

		// Insert task_property_values relationships
		for _, pvID := range taskRequest.PropertyValueIDs {
			_, err := a.db.CreateTaskPropertyValue(c.Request().Context(), db.CreateTaskPropertyValueParams{
				TaskID:          task.ID,
				PropertyValueID: pvID,
			})
			if err != nil {
				util.Log.Errorf("request - post %s - failed to create task_property_value - %s",
					resourceName, err.Error())
				return failedDBCreateError("task_property_value", err)
			}
			util.Log.Debugf("request - post %s - task_property_value created successfully", resourceName)
		}

		// Insert subject_percs (parsing "subjectId-perc")
		for _, sp := range taskRequest.SubjectPercIDs {
			parts := strings.Split(sp, "-")
			if len(parts) != 2 {
				util.Log.Warningf("request - post %s - invalid subjectPercId format: %s", resourceName, sp)
				continue
			}
			subjectID, err := strconv.ParseInt(parts[0], 10, 64)
			if err != nil {
				util.Log.Warningf("request - post %s - invalid subjectId in subjectPercId: %s", resourceName, sp)
				continue
			}
			perc, err := strconv.ParseFloat(parts[1], 64)
			if err != nil {
				util.Log.Warningf("request - post %s - invalid percentage in subjectPercId: %s", resourceName, sp)
				continue
			}

			_, err = a.db.CreateSubjectPerc(c.Request().Context(), db.CreateSubjectPercParams{
				TaskID:     task.ID,
				SubjectID:  subjectID,
				Percentage: perc,
			})
			if err != nil {
				util.Log.Errorf("request - post %s - failed to create subject_perc - %s",
					resourceName, err.Error())
				return failedDBCreateError("subject_perc", err)
			}
			util.Log.Debugf("request - post %s - subject_perc created successfully", resourceName)
		}

		result, err = a.db.GetTaskByID(c.Request().Context(), db.GetTaskByIDParams{ID: task.ID})
		if err != nil {
			util.Log.Errorf("request - post %s - failed to read from db: %v", resourceName, err)
			return failedDBReadError(resourceName, err)
		}

	case "levels":
		var levelData db.CreateLevelParams
		if err := c.Bind(&levelData); err != nil {
			util.Log.Errorf("request - post %s - malformed JSON body - %s", resourceName, err.Error())
			return badJSONBodyError(err)
		}

		if levelData.SubjectID == 0 {
			util.Log.Errorf("request - post %s - subject_id must be specified", resourceName)
			return emptyFieldError(resourceName, "subject_id")
		}

		result, err = a.db.CreateLevel(c.Request().Context(), levelData)

	default:
		util.Log.Errorf("request - post %s - unsupported resource", resourceName)
		return c.JSON(http.StatusBadRequest, map[string]string{
			"error": "unsupported resource type: " + resourceName,
		})
	}

	if err != nil {
		util.Log.Errorf("request - post %s - failed to create in db - %s", resourceName, err.Error())
		return failedDBCreateError(resourceName, err)
	}

	util.Log.Infof("request - post %s - created successfully", resourceName)
	return c.JSON(http.StatusCreated, result)
}

func (a *api) putResource(c echo.Context) error {
	// reading resource type and id to be updated
	resourceName := c.Param("resource")
	idStr := c.Param("id")

	util.Log.Infof("request - put %s", resourceName)

	id, err := strconv.Atoi(idStr)
	if err != nil {
		util.Log.Errorf("request - put %s - bad id param - %s", resourceName, err.Error())
		return badJSONBodyError(err)
	}

	var result any

	switch resourceName {
	case "categories":
		var data db.UpdateCategoryParams
		if err := c.Bind(&data); err != nil {
			util.Log.Errorf("request - put %s - malformed JSON body - %s", resourceName, err.Error())
			return badJSONBodyError(err)
		}

		// validity checks
		if data.Name == "" {
			util.Log.Errorf("request - put %s - name must be specified", resourceName)
			return emptyFieldError(resourceName, "name")
		}
		if data.Color == "" {
			util.Log.Errorf("request - put %s - color must be specified", resourceName)
			return emptyFieldError(resourceName, "color")
		}

		data.ID = int64(id)
		result, err = a.db.UpdateCategory(c.Request().Context(), data)

	case "properties":
		var data db.UpdatePropertyParams
		if err := c.Bind(&data); err != nil {
			util.Log.Errorf("request - put %s - malformed JSON body - %s", resourceName, err.Error())
			return badJSONBodyError(err)
		}

		// validity checks
		if data.Name == "" {
			util.Log.Errorf("request - put %s - name must be specified", resourceName)
			return emptyFieldError(resourceName, "name")
		}

		data.ID = int64(id)
		result, err = a.db.UpdateProperty(c.Request().Context(), data)

	case "property-values":
		var data db.UpdatePropertyValueParams
		if err := c.Bind(&data); err != nil {
			util.Log.Errorf("request - put %s - malformed JSON body - %s", resourceName, err.Error())
			return badJSONBodyError(err)
		}

		// validity checks
		if data.Value == "" {
			util.Log.Errorf("request - put %s - value must be specified", resourceName)
			return emptyFieldError(resourceName, "value")
		}
		if data.Color == "" {
			util.Log.Errorf("request - put %s - color must be specified", resourceName)
			return emptyFieldError(resourceName, "color")
		}

		data.ID = int64(id)
		result, err = a.db.UpdatePropertyValue(c.Request().Context(), data)

	case "subjects":
		var data db.UpdateSubjectParams
		if err := c.Bind(&data); err != nil {
			util.Log.Errorf("request - put %s - malformed JSON body - %s", resourceName, err.Error())
			return badJSONBodyError(err)
		}

		// validity checks
		if data.Name == "" {
			util.Log.Errorf("request - put %s - name must be specified", resourceName)
			return emptyFieldError(resourceName, "name")
		}

		data.ID = int64(id)
		result, err = a.db.UpdateSubject(c.Request().Context(), data)

	case "projects":
		// Custom struct to handle the API format
		var projectRequest struct {
			Name             string  `json:"name"`
			CategoryID       *int64  `json:"categoryId"`
			PropertyValueIDs []int64 `json:"propertyValueIds"`
		}

		if err := c.Bind(&projectRequest); err != nil {
			util.Log.Errorf("request - put %s - malformed JSON body - %s", resourceName, err.Error())
			return badJSONBodyError(err)
		}

		if projectRequest.Name == "" {
			util.Log.Errorf("request - put %s - name must be specified", resourceName)
			return emptyFieldError(resourceName, "name")
		}
		if projectRequest.CategoryID == nil {
			util.Log.Errorf("request - put %s - category_id must be specified", resourceName)
			return emptyFieldError(resourceName, "category_id")
		}

		// Update the project
		project, err := a.db.UpdateProject(c.Request().Context(), db.UpdateProjectParams{
			ID:         int64(id),
			Name:       projectRequest.Name,
			CategoryID: projectRequest.CategoryID,
		})
		if err != nil {
			util.Log.Errorf("request - put %s - failed to update project - %s", resourceName, err.Error())
			return failedDBUpdateError(resourceName, err)
		}

		// Delete existing project_property_values
		err = a.db.DeleteProjectPropertyValuesByProject(c.Request().Context(), db.DeleteProjectPropertyValuesByProjectParams{
			ProjectID: int64(id),
		})
		if err != nil {
			util.Log.Errorf("request - put %s - failed to delete existing project_property_values - %s", resourceName, err.Error())
			return failedDBUpdateError("project_property_values", err)
		}

		// Create new project_property_values relationships
		for _, propertyValueID := range projectRequest.PropertyValueIDs {
			_, err := a.db.CreateProjectPropertyValue(c.Request().Context(), db.CreateProjectPropertyValueParams{
				ProjectID:       int64(id),
				PropertyValueID: propertyValueID,
			})
			if err != nil {
				util.Log.Errorf("request - put %s - failed to create project_property_value - %s", resourceName, err.Error())
				return failedDBUpdateError("project_property_value", err)
			}
		}

		result = project

	case "tasks":
		// Custom struct to handle the API format
		var taskRequest struct {
			Title            string   `json:"title"`
			Description      *string  `json:"description"`
			ProjectID        int64    `json:"projectId"`
			PropertyValueIDs []int64  `json:"propertyValueIds"`
			SubjectPercIDs   []string `json:"subjectPercIds"` // format: "subjectId-perc"
			ActiveEffort     float64  `json:"activeEffort"`
		}

		if err := c.Bind(&taskRequest); err != nil {
			util.Log.Errorf("request - put %s - malformed JSON body - %s", resourceName, err.Error())
			return badJSONBodyError(err)
		}

		// Validations
		if taskRequest.Title == "" {
			util.Log.Errorf("request - put %s - title must be specified", resourceName)
			return emptyFieldError(resourceName, "title")
		}

		// Update the core task
		task, err := a.db.UpdateTask(c.Request().Context(), db.UpdateTaskParams{
			ID:           int64(id),
			Title:        taskRequest.Title,
			Description:  taskRequest.Description,
			ProjectID:    taskRequest.ProjectID,
			ActiveEffort: taskRequest.ActiveEffort,
		})
		if err != nil {
			util.Log.Errorf("request - put %s - failed to update task - %s", resourceName, err.Error())
			return failedDBUpdateError(resourceName, err)
		}

		// Delete existing task_property_values
		err = a.db.DeleteTaskPropertyValuesByTask(c.Request().Context(), db.DeleteTaskPropertyValuesByTaskParams{
			TaskID: int64(id),
		})
		if err != nil {
			util.Log.Errorf("request - put %s - failed to delete existing task_property_values - %s", resourceName, err.Error())
			return failedDBUpdateError("task_property_values", err)
		}

		// Recreate task_property_values relationships
		for _, pvID := range taskRequest.PropertyValueIDs {
			_, err := a.db.CreateTaskPropertyValue(c.Request().Context(), db.CreateTaskPropertyValueParams{
				TaskID:          int64(id),
				PropertyValueID: pvID,
			})
			if err != nil {
				util.Log.Errorf("request - put %s - failed to create task_property_value - %s", resourceName, err.Error())
				return failedDBUpdateError("task_property_value", err)
			}
		}

		// Delete existing subject_percs
		err = a.db.DeleteSubjectPercsByTask(c.Request().Context(), db.DeleteSubjectPercsByTaskParams{
			TaskID: int64(id),
		})
		if err != nil {
			util.Log.Errorf("request - put %s - failed to delete existing subject_percs - %s", resourceName, err.Error())
			return failedDBUpdateError("subject_percs", err)
		}

		// Recreate subject_percs
		for _, sp := range taskRequest.SubjectPercIDs {
			parts := strings.Split(sp, "-")
			if len(parts) != 2 {
				util.Log.Warningf("request - put %s - invalid subjectPercId format: %s", resourceName, sp)
				continue
			}
			subjectID, err := strconv.ParseInt(parts[0], 10, 64)
			if err != nil {
				util.Log.Warningf("request - put %s - invalid subjectId in subjectPercId: %s", resourceName, sp)
				continue
			}
			perc, err := strconv.ParseFloat(parts[1], 64)
			if err != nil {
				util.Log.Warningf("request - put %s - invalid percentage in subjectPercId: %s", resourceName, sp)
				continue
			}

			_, err = a.db.CreateSubjectPerc(c.Request().Context(), db.CreateSubjectPercParams{
				TaskID:     int64(id),
				SubjectID:  subjectID,
				Percentage: perc,
			})
			if err != nil {
				util.Log.Errorf("request - put %s - failed to create subject_perc - %s", resourceName, err.Error())
				return failedDBUpdateError("subject_perc", err)
			}
		}

		result, err = a.db.GetTaskByID(c.Request().Context(), db.GetTaskByIDParams{ID: task.ID})
		if err != nil {
			util.Log.Errorf("request - put %s - failed to read from db: %v", resourceName, err)
			return failedDBReadError(resourceName, err)
		}

	case "levels":
		var data db.UpdateLevelParams
		if err := c.Bind(&data); err != nil {
			util.Log.Errorf("request - put %s - malformed JSON body - %s", resourceName, err.Error())
			return badJSONBodyError(err)
		}

		data.ID = int64(id)
		result, err = a.db.UpdateLevel(c.Request().Context(), data)

	default:
		util.Log.Errorf("request - put %s - unsupported resource", resourceName)
		return c.JSON(http.StatusBadRequest, map[string]string{
			"error": "unsupported resource type: " + resourceName,
		})
	}

	if err != nil {
		util.Log.Errorf("request - put %s - failed to update in db - %s", resourceName, err.Error())
		return failedDBUpdateError(resourceName, err)
	}

	util.Log.Infof("request - put %s - updated id %d successfully", resourceName, id)

	return c.JSON(http.StatusOK, result)
}
