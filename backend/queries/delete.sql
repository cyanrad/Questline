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

-- name: DeleteSubjectPerc :exec
DELETE FROM subject_percs WHERE id = ?;

-- name: DeleteTaskPropertyValue :exec
DELETE FROM task_property_values
WHERE task_id = ? AND property_value_id = ?;

-- name: DeleteLevel :exec
DELETE FROM level WHERE id = ?;
