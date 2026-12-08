/*
 * Lifecycle hook for Project.SlackMessage: pasted messages mark their project so the AI to-do suggestions are
 * refreshed (see Project#generatePendingTodos).
 */

function afterCreate(objs) {
  Project.markMaterialChanged(
    objs.mapToStr(function (obj) {
      return obj.project ? obj.project.id : null;
    })
  );
  return ObjError.arrayBuilder().build();
}
