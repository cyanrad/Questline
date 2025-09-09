-- name: GetCategoryByID :one
SELECT * FROM categories WHERE id = ?;

-- name: ListCategories :many
SELECT * FROM categories;

-- name: GetProjectByID :one
SELECT * FROM projects WHERE id = ?;

-- name: ListProjects :many
SELECT * FROM projects;

-- name: GetPropertyByID :one
SELECT * FROM properties WHERE id = ?;

-- name: ListProperties :many
SELECT * FROM properties;

-- name: GetPropertyValueByID :one
SELECT * FROM property_values WHERE id = ?;

-- name: ListPropertyValues :many
SELECT * FROM property_values;

-- name: GetSubjectByID :one
SELECT * FROM subjects WHERE id = ?;

-- name: ListSubjects :many
SELECT * FROM subjects;

-- name: GetTaskByID :one
SELECT * FROM tasks WHERE id = ?;

-- name: ListTasks :many
SELECT * FROM tasks;

-- name: GetSubjectPercByID :one
SELECT * FROM subject_percs WHERE id = ?;

-- name: ListSubjectPercs :many
SELECT * FROM subject_percs;

-- name: GetTaskPropertyValue :one
SELECT * FROM task_property_values
WHERE task_id = ? AND property_value_id = ?;

-- name: ListTaskPropertyValues :many
SELECT * FROM task_property_values;

-- name: GetLevelByID :one
SELECT * FROM level WHERE id = ?;

-- name: ListLevels :many
SELECT * FROM level;
