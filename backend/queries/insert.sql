-- name: CreateCategory :one
INSERT INTO categories (name, color)
VALUES (?, ?)
RETURNING *;

-- name: CreateProject :one
INSERT INTO projects (name, category_id)
VALUES (?, ?)
RETURNING *;

-- name: CreateProperty :one
INSERT INTO properties (name, is_project)
VALUES (?, ?)
RETURNING *;

-- name: CreatePropertyValue :one
INSERT INTO property_values (value, priority, property_id, color, xp_modifier, is_complete)
VALUES (?, ?, ?, ?, ?, ?)
RETURNING *;

-- name: CreateSubject :one
INSERT INTO subjects (name, parent_subject_id)
VALUES (?, ?)
RETURNING *;

-- name: CreateTask :one
INSERT INTO tasks (title, description, project_id, active_effort)
VALUES (?, ?, ?, ?)
RETURNING *;

-- name: CreateSubjectPerc :one
INSERT INTO subject_percs (task_id, subject_id, percentage)
VALUES (?, ?, ?)
RETURNING *;

-- name: CreateTaskPropertyValue :one
INSERT INTO task_property_values (task_id, property_value_id)
VALUES (?, ?)
RETURNING *;

-- name: CreateProjectPropertyValue :one
INSERT INTO project_property_values (project_id, property_value_id)
VALUES (?, ?)
RETURNING *;

-- name: CreateLevel :one
INSERT INTO level (subject_id, xp)
VALUES (?, ?)
RETURNING *;
