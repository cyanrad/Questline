package main

import "main/db"

type api struct {
	db *db.Queries
}

func CreateAPI(db *db.Queries) api {
	return api{db}
}
