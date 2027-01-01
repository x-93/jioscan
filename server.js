//app.js
const express = require('express');
const http = require('http');
const path = require('path');
const apiHandler = require('./api/[...route]');

let app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'build')));
const port = process.env.PORT || '8080';
app.set('port', port);
const server = http.createServer(app);

app.all('/api/*', (req, res) => apiHandler(req, res));

app.get("/*", (req, res) => {
    res.sendFile(path.join(__dirname, "build", "index.html"), err => {
        if (err) {
            console.log(err);
        }
    });
});
server.listen(port, () => console.log(`Running on localhost:${port}`));