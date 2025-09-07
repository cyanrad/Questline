-- name: CreateColorClass :exec
INSERT INTO color_classes (background_class, text_class, border_class)
VALUES (?, ?, ?);

