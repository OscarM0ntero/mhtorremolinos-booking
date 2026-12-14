-- Tables that existed before the first migration, as far as the server code needs them.
-- Only for the tests: the database is created from this file and then every migration of
-- db/migrations runs on top, in order, as on the server. It holds no real data.

CREATE TABLE usuarios (
  id_usuario int(11) NOT NULL AUTO_INCREMENT,
  nombre varchar(100) NOT NULL,
  apellidos varchar(100) NOT NULL,
  email varchar(150) NOT NULL,
  telefono varchar(20) DEFAULT NULL,
  prefijo varchar(10) DEFAULT NULL,
  contrasena varchar(255) NOT NULL,
  rol enum('cliente','administrador') NOT NULL DEFAULT 'cliente',
  PRIMARY KEY (id_usuario),
  UNIQUE KEY email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE reservas (
  id_reserva int(11) NOT NULL AUTO_INCREMENT,
  id_usuario int(11) DEFAULT NULL,
  fecha_inicio date NOT NULL,
  fecha_fin date NOT NULL,
  n_personas int(11) NOT NULL,
  bebe tinyint(1) NOT NULL DEFAULT 0,
  mascota tinyint(1) NOT NULL DEFAULT 0,
  nota_adicional text DEFAULT NULL,
  precio_total decimal(10,2) NOT NULL,
  dias_cancelacion int(11) DEFAULT NULL,
  precio_mascota_noche decimal(10,2) DEFAULT NULL,
  estado_reserva enum('Pendiente','Confirmada','Rechazada','Cancelada','Finalizada') NOT NULL DEFAULT 'Pendiente',
  PRIMARY KEY (id_reserva),
  KEY id_usuario (id_usuario),
  CONSTRAINT reservas_ibfk_1 FOREIGN KEY (id_usuario) REFERENCES usuarios (id_usuario)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE disponibilidad (
  id_disponibilidad int(11) NOT NULL AUTO_INCREMENT,
  fecha date NOT NULL,
  precio decimal(10,2) DEFAULT NULL,
  estado enum('disponible','reservada','cerrada','booking','airbnb') NOT NULL DEFAULT 'disponible',
  fuente varchar(20) NOT NULL DEFAULT 'local',
  id_reserva int(11) DEFAULT NULL,
  actualizado timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (id_disponibilidad),
  UNIQUE KEY fecha (fecha)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE contenido (
  id_contenido int(11) NOT NULL AUTO_INCREMENT,
  titulo_es varchar(255) DEFAULT NULL,
  titulo_en varchar(255) DEFAULT NULL,
  titulo_de varchar(255) DEFAULT NULL,
  titulo_no varchar(255) DEFAULT NULL,
  texto_es mediumtext DEFAULT NULL,
  texto_en mediumtext DEFAULT NULL,
  texto_de mediumtext DEFAULT NULL,
  texto_no mediumtext DEFAULT NULL,
  pagina varchar(50) NOT NULL,
  PRIMARY KEY (id_contenido)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE imagenes (
  id int(11) NOT NULL AUTO_INCREMENT,
  url varchar(255) NOT NULL,
  url_thumbnail varchar(255) DEFAULT NULL,
  alt varchar(255) DEFAULT NULL,
  orden int(11) DEFAULT NULL,
  pagina varchar(50) DEFAULT NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
