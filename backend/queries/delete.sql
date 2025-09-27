-- name: DeleteCategory :exec
DELETE FROM categories WHERE id = ?;

-- name: DeleteProject :exec
DELETE FROM projects WHERE id = ?;

-- name: DeleteProperty :exec
DELETE FROM properties WHERE id = ?;

-- name: DeletePropertyValue :exec
DELETE FROM property_values WHERE id = ?;

-- name: DeleteSubject :exec
DELETE FROM subjects WHERE id = ?;

-- name: DeleteTask :exec
DELETE FROM tasks WHERE id = ?;

-- name: DeleteSubjectPercsByTask :exec
DELETE FROM subject_percs WHERE task_id = ?;

-- name: DeleteTaskPropertyValue :exec
DELETE FROM task_property_values
WHERE task_id = ? AND property_value_id = ?;

-- name: DeleteProjectPropertyValue :exec
DELETE FROM project_property_values
WHERE project_id = ? AND property_value_id = ?;

-- name: DeleteProjectPropertyValuesByProject :exec
DELETE FROM project_property_values 
WHERE project_id = ?;

-- name: DeleteTaskPropertyValuesByTask :exec
DELETE FROM task_property_values 
WHERE task_id = ?;

-- name: DeleteLevel :exec
DELETE FROM level WHERE id = ?;
