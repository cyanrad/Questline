CREATE TABLE color_classes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    background_class TEXT,
    text_class TEXT,
    border_class TEXT
);

CREATE TABLE categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    color_class_id INTEGER,
    FOREIGN KEY (color_class_id) REFERENCES color_classes(id)
);

CREATE TABLE projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category_id INTEGER,
    FOREIGN KEY (category_id) REFERENCES categories(id)
);

CREATE TABLE properties (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category_id INTEGER,
    FOREIGN KEY (category_id) REFERENCES categories(id)
);

CREATE TABLE property_values (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    value TEXT NOT NULL,
    property_id INTEGER NOT NULL,
    color_class_id INTEGER,
    xp_modifier REAL NOT NULL,
    FOREIGN KEY (property_id) REFERENCES properties(id),
    FOREIGN KEY (color_class_id) REFERENCES color_classes(id)
);

CREATE TABLE subjects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    parent_subject_id INTEGER,
    FOREIGN KEY (parent_subject_id) REFERENCES subjects(id)
);

CREATE TABLE tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT,
    project_id INTEGER,
    active_effort REAL NOT NULL,
    FOREIGN KEY (project_id) REFERENCES projects(id)
);

CREATE TABLE subject_percs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER NOT NULL,
    subject_id INTEGER NOT NULL,
    percentage REAL NOT NULL,
    FOREIGN KEY (task_id) REFERENCES tasks(id),
    FOREIGN KEY (subject_id) REFERENCES subjects(id)
);

CREATE TABLE task_property_values (
    task_id INTEGER NOT NULL,
    property_value_id INTEGER NOT NULL,
    PRIMARY KEY (task_id, property_value_id),
    FOREIGN KEY (task_id) REFERENCES tasks(id),
    FOREIGN KEY (property_value_id) REFERENCES property_values(id)
);

CREATE TABLE level (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    subject_id INTEGER NOT NULL,
    xp INTEGER NOT NULL,
    FOREIGN KEY (subject_id) REFERENCES subjects(id)
);
