const express = require("express");
const apiHandler = require("../api/[...route]");

module.exports = function (app) {
  app.use("/api", express.json());
  app.use("/api", (req, res) => {
    req.url = "/api" + (req.url === "/" ? "" : req.url);
    return apiHandler(req, res);
  });
};
