-- name: GetColorClass :one
SELECT * FROM color_classes
WHERE id = ?;

-- name: ListColorClasses :many
SELECT * FROM color_classes
ORDER BY id;
