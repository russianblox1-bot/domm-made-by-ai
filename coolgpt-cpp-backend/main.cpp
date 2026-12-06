#include <utility>
#include <boost/asio.hpp>
#include <boost/beast.hpp>
#include <nlohmann/json.hpp>
#include <algorithm>
#include <cstdlib>
#include <iostream>
#include <string>
#include <vector>

namespace asio = boost::asio;
namespace beast = boost::beast;
namespace http = beast::http;
using tcp = asio::ip::tcp;
using json = nlohmann::json;

json process_text(const json& input) {
    if (!input.contains("text") || !input["text"].is_string())
        throw std::invalid_argument("text must be a string");
    std::string raw = input["text"].get<std::string>();
    std::string normalized;
    bool pending_space = false;
    for (unsigned char ch : raw) {
        if (std::isspace(ch)) {
            if (!normalized.empty()) pending_space = true;
        } else {
            if (pending_space) normalized.push_back(' ');
            normalized.push_back(static_cast<char>(ch));
            pending_space = false;
        }
    }
    if (normalized.empty()) throw std::invalid_argument("text must not be empty");
    int max_chars = input.value("max_chars", 1800);
    max_chars = std::clamp(max_chars, 100, 4000);
    std::vector<std::string> chunks;
    std::string current, word;
    auto flush_word = [&]() {
        if (word.empty()) return;
        if (!current.empty() && current.size() + 1 + word.size() > static_cast<size_t>(max_chars)) {
            chunks.push_back(current);
            current.clear();
        }
        if (!current.empty()) current.push_back(' ');
        current += word;
        word.clear();
    };
    for (char ch : normalized) {
        if (ch == ' ') flush_word();
        else word.push_back(ch);
    }
    flush_word();
    size_t words = normalized.empty() ? 0 : 1;
    for (char ch : normalized) if (ch == ' ') ++words;
    return json{{"text", normalized}, {"characters", normalized.size()}, {"words", words}, {"chunks", chunks}};
}

void handle(tcp::socket socket) {
    beast::error_code ec;
    beast::flat_buffer buffer;
    http::request<http::string_body> req;
    http::read(socket, buffer, req, ec);
    if (ec) return;
    http::response<http::string_body> res{http::status::ok, req.version()};
    res.set(http::field::server, "COOLGPT-Cpp");
    res.set(http::field::content_type, "application/json");
    json output;
    if (req.method() == http::verb::get && req.target() == "/health") {
        res.set(http::field::content_type, "text/plain");
        res.body() = "ok";
    } else if (req.method() == http::verb::post && req.target() == "/v1/process") {
        try {
            if (req.body().size() > 102400) throw std::length_error("request body too large");
            output = process_text(json::parse(req.body()));
            res.body() = output.dump();
        } catch (const std::length_error& e) {
            res.result(http::status::payload_too_large);
            res.body() = json{{"error", e.what()}}.dump();
        } catch (const std::exception& e) {
            res.result(http::status::bad_request);
            res.body() = json{{"error", e.what()}}.dump();
        }
    } else {
        res.result(http::status::not_found);
        res.body() = json{{"error", "not found"}}.dump();
    }
    res.prepare_payload();
    http::write(socket, res, ec);
    socket.shutdown(tcp::socket::shutdown_send, ec);
}

int main() {
    try {
        const auto port = static_cast<unsigned short>(std::stoi(std::getenv("PORT") ? std::getenv("PORT") : "8080"));
        asio::io_context ioc{1};
        tcp::acceptor acceptor{ioc, {tcp::v4(), port}};
        std::cout << "COOLGPT C++ backend listening on " << port << std::endl;
        for (;;) {
            tcp::socket socket{ioc};
            acceptor.accept(socket);
            handle(std::move(socket));
        }
    } catch (const std::exception& e) {
        std::cerr << "Fatal: " << e.what() << std::endl;
        return 1;
    }
}
