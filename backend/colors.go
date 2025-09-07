package main

import (
	"context"
	"encoding/json"
	"main/db"
	"main/util"
	"os"
	"path/filepath"
)

func ingestColors(dbConn *databaseConn) error {
	util.Log.Info("reading color info from color class")

	// reading json file
	colorClassFilePath := filepath.Join(util.MEDIA_PATH, "colorClasses.json")
	colorClassesJSON, err := os.ReadFile(colorClassFilePath)
	if err != nil {
		util.Log.Error("failed to read color classes JSON")
		return err
	}

	// getting json data
	colorClasses := []db.CreateColorClassParams{}
	err = json.Unmarshal(colorClassesJSON, &colorClasses)
	if err != nil {
		util.Log.Error("failed to parse color classes JSON")
		return err
	}

	// clearning the table so we don't get duplicates
	util.Log.Info("clearning colors table")
	err = dbConn.Queries.ClearColorClasses(context.Background())
	if err != nil {
		util.Log.Error("failed to delete color classes")
		return err
	}

	// inserting colors into the database
	util.Log.Info("inserting colors")
	for i, color := range colorClasses {
		util.Log.Infof("creating color class - index %d", i)
		err := dbConn.Queries.CreateColorClass(context.Background(), color)
		if err != nil {
			util.Log.Errorf("failed to create color classes - index %d", i)
			return err
		}
	}

	return nil
}
