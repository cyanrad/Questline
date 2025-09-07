package main

import (
	"database/sql"
	"main/db"
	"main/util"
)

type databaseConn struct {
	Conn    *sql.DB
	Queries *db.Queries
}

func CreateDatabase() databaseConn {
	conn, err := sql.Open("sqlite3", util.DATABASE_PATH)
	if err != nil {
		panic(err)
	}

	queries := db.New(conn)
	return databaseConn{
		Conn:    conn,
		Queries: queries,
	}
}
