/*
 * Lifecycle hook for InboxEmail: a new email marks every project whose email rules it matches, so their AI to-do
 * suggestions are refreshed (see Project#generatePendingTodos).
 */

function afterCreate(objs) {
  var ids = ArrayType.ofStr().makeBuilder();
  objs.each(function (email) {
    Project.projectsForEmail(email).each(function (id) {
      ids.add(id);
    });
  });
  Project.markMaterialChanged(ids.build());
  return ObjError.arrayBuilder().build();
}
