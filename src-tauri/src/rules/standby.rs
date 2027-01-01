//! The sources behind the first ones of a rule (F178): asked while none of the first ones answers.

use std::collections::{HashMap, HashSet};

use super::types::FollowRule;
use crate::db::Db;
use crate::error::IpcError;
use crate::settings::Mode;
use crate::sources::{self, Health};

/// Which sources can be asked now, and which of them did not answer three times in a row.
#[derive(Debug, Default)]
pub struct Standby {
    on: HashSet<String>,
    failing: HashSet<String>,
}

impl Standby {
    pub async fn load(db: &Db, mode: Mode, hide18: bool) -> Result<Self, IpcError> {
        let on = sources::automatic_ids(db, mode, hide18).await?;
        let health = sources::health_by_source(db).await?;
        let failing = health
            .into_iter()
            .filter(|(_, health)| *health == Health::Failing)
            .map(|(id, _)| id);
        Ok(Self {
            on: on.into_iter().collect(),
            failing: failing.collect(),
        })
    }

    /// None of the first sources of this rule answers, and there is another one to ask.
    pub fn stands_in(&self, rule: &FollowRule) -> bool {
        let is_gone = |id: &String| !self.on.contains(id) || self.failing.contains(id);
        !rule.source_ids.is_empty()
            && rule.source_ids.iter().all(is_gone)
            && rule.backup_source_ids.iter().any(|id| self.on.contains(id))
    }

    /// The rule with the sources it asks this time. The first ones are asked too, to see when they are back.
    pub fn now(&self, rule: &FollowRule) -> FollowRule {
        if self.stands_in(rule) {
            with_backup(rule)
        } else {
            rule.clone()
        }
    }
}

/// The rule with the sources behind the first ones next to them.
pub fn with_backup(rule: &FollowRule) -> FollowRule {
    let mut rule = rule.clone();
    if !rule.source_ids.is_empty() {
        rule.source_ids.append(&mut rule.backup_source_ids);
    }
    rule
}

/// One of the first sources of this rule answered.
pub fn is_back(rule: &FollowRule, answered: &HashSet<String>) -> bool {
    rule.source_ids.iter().any(|id| answered.contains(id))
}

/// The series whose names the sources behind the first ones were searched for, with those sources.
pub type Stood = HashMap<i64, Vec<String>>;
