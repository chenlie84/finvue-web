-- 行业融资雷达：公开融资事件（投资界等公开资讯源）
CREATE TABLE IF NOT EXISTS `finvue_funding_events` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `url` VARCHAR(512) NOT NULL COMMENT '来源链接，用于去重',
  `title` VARCHAR(512) NOT NULL DEFAULT '',
  `project` VARCHAR(128) NOT NULL DEFAULT '',
  `round` VARCHAR(64) NOT NULL DEFAULT '',
  `amount` VARCHAR(64) NOT NULL DEFAULT '',
  `sector` VARCHAR(64) NOT NULL DEFAULT '',
  `investors` JSON NULL,
  `summary` TEXT NULL,
  `source` VARCHAR(64) NOT NULL DEFAULT '',
  `published_at` DATETIME NULL,
  `fetched_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_url` (`url`(255)),
  KEY `idx_published` (`published_at`),
  KEY `idx_sector` (`sector`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='行业融资雷达事件';
