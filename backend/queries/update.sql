-- name: UpdateCategory :one
UPDATE categories
SET name = ?, color = ?
WHERE id = ?
RETURNING *;

-- name: UpdateProject :one
UPDATE projects
SET name = ?, category_id = ?
WHERE id = ?
RETURNING *;

-- name: UpdateProperty :one
UPDATE properties
SET name = ?, is_project = ?
WHERE id = ?
RETURNING *;

-- name: UpdatePropertyValue :one
UPDATE property_values
SET value = ?, priority = ?, property_id = ?, color = ?, xp_modifier = ?, is_complete = ?
WHERE id = ?
RETURNING *;

-- name: UpdateSubject :one
UPDATE subjects
SET name = ?, parent_subject_id = ?
WHERE id = ?
RETURNING *;

-- name: UpdateTask :one
UPDATE tasks
SET title = ?, description = ?, project_id = ?, active_effort = ?
WHERE id = ?
RETURNING *;

-- name: UpdateSubjectPerc :one
UPDATE subject_percs
SET task_id = ?, subject_id = ?, percentage = ?
WHERE id = ?
RETURNING *;

-- name: UpdateLevel :one
UPDATE level
SET subject_id = ?, xp = ?
WHERE id = ?
RETURNING *;
