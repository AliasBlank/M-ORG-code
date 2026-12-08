/*
 * Builds the account menu's summary of the signed-in user. Only display-safe User fields are copied.
 */

var OPEN_TODO_STATUSES = ['To do (user)', 'In progress (user)', 'Ready for review', 'Blocked'];

function forCurrentUser() {
  var user = User.myUser();
  var userId = user.id;
  var signInFirst = user.firstName || '';
  var signInLast = user.lastName || '';
  var signInName = (signInFirst + ' ' + signInLast).trim() || user.name || user.email || userId;
  var profile = AccountProfile.forId(userId);
  var first = profile ? profile.firstName || '' : signInFirst;
  var last = profile ? profile.lastName || '' : signInLast;
  var fullName = (first + ' ' + last).trim();

  var roles = [];
  (user.groups || []).forEach(function (group) {
    if (group && group.id) {
      roles.push(group.id);
    }
  });
  var isAdmin = roles.some(function (role) {
    return /admin/i.test(role);
  });

  var app = C3.app();
  var environment = null;
  try {
    environment = C3.env().name;
  } catch (e) {
    environment = null;
  }

  var firstProject = Project.fetch({ include: 'meta.created', order: 'ascending(meta.created)', limit: 1 }).objs;
  var latestProject = Project.fetch({ include: 'meta.updated', order: 'descending(meta.updated)', limit: 1 }).objs;

  return AccountSummary.make({
    userId: userId,
    displayName: fullName || signInName,
    firstName: first || null,
    lastName: last || null,
    signInName: signInName,
    hasCustomName: !!profile,
    email: user.email || null,
    roles: roles,
    isAdmin: isAdmin,
    environment: environment,
    application: app ? app.name : null,
    projectCount: Project.fetchCount({}),
    activeProjectCount: Project.fetchCount({ filter: "status != 'Completed' || !exists(status)" }),
    projectsCreated: Project.fetchCount({ filter: Filter.eq('meta.createdBy', userId) }),
    openTodoCount: Project.Task.fetchCount({ filter: Filter.intersects('status', OPEN_TODO_STATUSES) }),
    reviewTodoCount: Project.Task.fetchCount({ filter: Filter.eq('status', 'Ready for review') }),
    completedTodoCount: Project.Task.fetchCount({ filter: Filter.eq('status', 'Completed') }),
    memberSince: firstProject.length ? firstProject[0].meta.created : null,
    lastActivityAt: latestProject.length ? latestProject[0].meta.updated : null,
  });
}

function _cleanName(value, label) {
  var name = (value == null ? '' : String(value)).replace(/\s+/g, ' ').trim();
  if (name.length > AccountSummary.MAX_NAME_LENGTH) {
    throw new Error(label + ' can be at most ' + AccountSummary.MAX_NAME_LENGTH + ' characters.');
  }
  return name;
}

function updateName(firstName, lastName) {
  var userId = User.myUser().id;
  var first = _cleanName(firstName, 'First name');
  var last = _cleanName(lastName, 'Last name');
  if (!first && !last) {
    // Back to the sign-in name.
    if (AccountProfile.forId(userId)) {
      AccountProfile.make({ id: userId }).remove();
    }
  } else if (!first) {
    throw new Error('Enter a first name.');
  } else {
    AccountProfile.make({ id: userId, firstName: first, lastName: last || null }).upsert();
  }
  return forCurrentUser();
}
