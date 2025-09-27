-- name: GetCategoryByID :one
SELECT * FROM categories WHERE id = ?;

-- name: ListCategories :many
SELECT * FROM categories;

-- name: GetProjectByID :one
SELECT
    p.id,
    p.name,
    p.category_id,
    COALESCE(json_group_array(ppv.property_value_id), '[]') AS property_value_ids
FROM projects p
LEFT JOIN project_property_values ppv
    ON p.id = ppv.project_id
WHERE p.id = ?
GROUP BY p.id;

-- name: ListProjects :many
SELECT
    p.id,
    p.name,
    p.category_id,
    COALESCE(json_group_array(ppv.property_value_id), '[]') AS property_value_ids
FROM projects p
LEFT JOIN project_property_values ppv
    ON p.id = ppv.project_id
GROUP BY p.id;

-- name: GetTaskByID :one
SELECT
    t.id,
    t.title,
    t.description,
    t.project_id,
    t.active_effort,
    COALESCE(json_group_array(DISTINCT tpv.property_value_id), '[]') AS property_value_ids,
    COALESCE(json_group_array(DISTINCT s.id), '[]')                  AS subject_perc_ids
FROM tasks t
LEFT JOIN task_property_values tpv  ON t.id = tpv.task_id
LEFT JOIN subject_percs s           ON t.id = s.task_id
WHERE t.id = ?
GROUP BY t.id;

-- name: ListTasks :many
SELECT
    t.id,
    t.title,
    t.description,
    t.project_id,
    t.active_effort,
    COALESCE(json_group_array(DISTINCT tpv.property_value_id), '[]') AS property_value_ids,
    COALESCE(json_group_array(DISTINCT s.id), '[]')                  AS subject_perc_ids
FROM tasks t
LEFT JOIN task_property_values tpv  ON t.id = tpv.task_id
LEFT JOIN subject_percs s           ON t.id = s.task_id
GROUP BY t.id;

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
